-- Additive and idempotent. Existing app_users is legacy display data, never credentials.
BEGIN;
CREATE TABLE IF NOT EXISTS public.access_users (
  id text PRIMARY KEY,
  payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (payload->>'id' = id),
  CHECK (jsonb_typeof(payload->'roles') = 'array'),
  CHECK (length(payload->>'passwordHash') > 40)
);
CREATE UNIQUE INDEX IF NOT EXISTS access_users_username_idx ON public.access_users (lower(payload->>'username'));
CREATE TABLE IF NOT EXISTS public.access_roles (
  role text PRIMARY KEY CHECK (role IN ('DIRECTOR_GENERAL','LIDER_ADMINISTRACION','LIDER_INYECCION','SUPERVISOR_CALIDAD')),
  permissions jsonb NOT NULL CHECK (jsonb_typeof(permissions) = 'array'),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.access_events (
  id text PRIMARY KEY,
  payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.access_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.access_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.access_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.access_users, public.access_roles, public.access_events FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.access_users, public.access_roles, public.access_events TO service_role;
COMMIT;
