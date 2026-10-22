#!/usr/bin/env bash
# Deploy only the read-only MCP, reusing the API's connection configuration.
set -euo pipefail
umask 077
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
PROJECT_ID="${GCP_PROJECT_ID:-dashboard-plasyect}"
REGION="${GCP_REGION:-us-central1}"
ACCOUNT="${GCP_ACCOUNT:-lf.bedia@gmail.com}"
SOURCE_SERVICE="${PLASYECT_API_SERVICE:-plasyect-api}"
SERVICE="${MCP_CLOUD_RUN_SERVICE:-plasyect-mcp}"
SECRET="${MCP_TOKEN_SECRET:-PLASYECT_MCP_SHARED_TOKEN}"
CONNECTION_DIR="${MCP_CONNECTION_DIR:-${HOME}/.config/plasyect/mcp}"
if [[ "$SERVICE" == "$SOURCE_SERVICE" ]]; then
  echo 'MCP and API must be separate services.' >&2
  exit 1
fi
mkdir -p "$CONNECTION_DIR"
chmod 700 "$CONNECTION_DIR"
BUILD_CONTEXT="$(mktemp -d)"
trap 'rm -rf "$BUILD_CONTEXT"' EXIT
gcloud projects describe "$PROJECT_ID" --account="$ACCOUNT" --format='value(projectId)' >/dev/null
gcloud run services describe "$SOURCE_SERVICE" --project="$PROJECT_ID" --region="$REGION" --account="$ACCOUNT" \
  --format=json > "$BUILD_CONTEXT/api-service.json"
# Retain a configuration/traffic snapshot for rollback; no secret values are fetched.
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
cp "$BUILD_CONTEXT/api-service.json" "$CONNECTION_DIR/api-before-${STAMP}.json"
if gcloud run services describe "$SERVICE" --project="$PROJECT_ID" --region="$REGION" --account="$ACCOUNT" \
  --format=json > "$CONNECTION_DIR/mcp-before-${STAMP}.json" 2>/dev/null; then
  echo "Previous MCP state saved: $CONNECTION_DIR/mcp-before-${STAMP}.json"
else
  rm -f "$CONNECTION_DIR/mcp-before-${STAMP}.json"
fi

# Copy only the existing ERP connection and plant settings, never JWT/Gemini keys.
node --input-type=module - "$BUILD_CONTEXT" <<'NODE'
import fs from 'node:fs';
const dir = process.argv[2];
const baseline = JSON.parse(fs.readFileSync(`${dir}/api-service.json`, 'utf8'));
const spec = baseline.spec.template.spec;
const env = spec.containers[0].env ?? [];
const variables = { NODE_ENV: 'production' };
const copied = ['DEFAULT_TENANT_ID', 'BIGZAP_BATCH_LIMIT', 'BIGZAP_ACTIVE_DAYS', 'BIGZAP_PLANT_ACTIVE_DAYS', 'PLANT_TZ', 'PGSSL'];
for (const item of env) if (copied.includes(item.name) && item.value !== undefined) variables[item.name] = item.value;
const hasPg = env.some(item => item.name === 'DATABASE_URL');
const connections = hasPg ? ['DATABASE_URL'] : ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY'];
const secrets = [];
for (const name of connections) {
  const item = env.find(item => item.name === name);
  if (!item) throw new Error(`Source API is missing ${name}`);
  if (item.valueFrom?.secretKeyRef) {
    const ref = item.valueFrom.secretKeyRef;
    secrets.push(`${name}=${ref.name}:${ref.key}`);
  } else {
    throw new Error(`${name} must be a Secret Manager reference on the source API.`);
  }
}
fs.writeFileSync(`${dir}/env.json`, JSON.stringify(variables));
fs.writeFileSync(`${dir}/connection-secrets.txt`, secrets.join(','));
fs.writeFileSync(`${dir}/service-account.txt`, spec.serviceAccountName);
NODE
SERVICE_ACCOUNT="$(cat "$BUILD_CONTEXT/service-account.txt")"
CONNECTION_SECRETS="$(cat "$BUILD_CONTEXT/connection-secrets.txt")"

if ! gcloud secrets describe "$SECRET" --account="$ACCOUNT" --project="$PROJECT_ID" >/dev/null 2>&1; then
  node --input-type=module - "$CONNECTION_DIR/shared-token.txt" <<'NODE'
import fs from 'node:fs';
import { randomBytes } from 'node:crypto';
fs.writeFileSync(process.argv[2], randomBytes(32).toString('base64url'), { mode: 0o600 });
NODE
  gcloud secrets create "$SECRET" --replication-policy=automatic --data-file="$CONNECTION_DIR/shared-token.txt" \
    --account="$ACCOUNT" --project="$PROJECT_ID" >/dev/null
fi
# Reuse the existing version rather than rotating on every deployment.
TOKEN_VERSION="$(gcloud secrets versions list "$SECRET" --filter='state=ENABLED' --sort-by='~createTime' --limit=1 \
  --account="$ACCOUNT" --project="$PROJECT_ID" --format='value(name.basename())')"
if [[ -z "$TOKEN_VERSION" ]]; then echo 'No enabled MCP token version.' >&2; exit 1; fi
gcloud secrets versions access "$TOKEN_VERSION" --secret="$SECRET" --account="$ACCOUNT" --project="$PROJECT_ID" \
  > "$CONNECTION_DIR/shared-token.txt"
# Only grant this existing runtime identity access to the dedicated MCP token.
gcloud secrets add-iam-policy-binding "$SECRET" --member="serviceAccount:${SERVICE_ACCOUNT}" \
  --role=roles/secretmanager.secretAccessor --account="$ACCOUNT" --project="$PROJECT_ID" >/dev/null

cp "$BACKEND_DIR/package.json" "$BACKEND_DIR/package-lock.json" "$BACKEND_DIR/tsconfig.json" "$BUILD_CONTEXT/"
cp "$BACKEND_DIR/Dockerfile.mcp" "$BUILD_CONTEXT/Dockerfile"
cp -R "$BACKEND_DIR/src" "$BUILD_CONTEXT/src"
# Exclude deployment metadata and source credentials from the build upload.
cat > "$BUILD_CONTEXT/.gcloudignore" <<'IGNORE'
api-service.json
env.json
connection-secrets.txt
service-account.txt
IGNORE
echo "Deploying ${SERVICE} in ${PROJECT_ID}/${REGION} as ${ACCOUNT}"
gcloud run deploy "$SERVICE" --source="$BUILD_CONTEXT" --project="$PROJECT_ID" --region="$REGION" --account="$ACCOUNT" \
  --service-account="$SERVICE_ACCOUNT" --allow-unauthenticated --ingress=all \
  --env-vars-file="$BUILD_CONTEXT/env.json" \
  --set-secrets="${CONNECTION_SECRETS},MCP_SHARED_TOKEN=${SECRET}:${TOKEN_VERSION}" \
  --memory=512Mi --cpu=1 --concurrency=10 --max-instances=3 --timeout=120 --quiet
SERVICE_URL="$(gcloud run services describe "$SERVICE" --project="$PROJECT_ID" --region="$REGION" --account="$ACCOUNT" --format='value(status.url)')"
node --input-type=module - "$CONNECTION_DIR" "$SERVICE_URL" <<'NODE'
import fs from 'node:fs';
const [dir, url] = process.argv.slice(2);
fs.writeFileSync(`${dir}/connection.env`, `MCP_URL=${url}/mcp\nMCP_TOKEN_FILE=${dir}/shared-token.txt\n`, { mode: 0o600 });
NODE
gcloud run services describe "$SERVICE" --project="$PROJECT_ID" --region="$REGION" --account="$ACCOUNT" \
  --format=json > "$CONNECTION_DIR/mcp-after-${STAMP}.json"
echo "MCP URL: ${SERVICE_URL}/mcp"
echo "Connection configuration: ${CONNECTION_DIR}/connection.env"
echo "Shared token file (not printed): ${CONNECTION_DIR}/shared-token.txt"
