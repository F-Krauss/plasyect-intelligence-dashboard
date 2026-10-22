import fs from 'node:fs';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const url = process.env.MCP_URL;
const token = process.env.MCP_SHARED_TOKEN ?? (process.env.MCP_TOKEN_FILE ? fs.readFileSync(process.env.MCP_TOKEN_FILE, 'utf8').trim() : '');
if (!url || !token) throw new Error('Set MCP_URL and MCP_TOKEN_FILE (or MCP_SHARED_TOKEN). Never pass the token as a command argument.');
assert.equal((await fetch(url, { method: 'POST' })).status, 401);
assert.equal((await fetch(url, { method: 'POST', headers: { Authorization: 'Bearer wrong-token' } })).status, 401);
const client = new Client({ name: 'plasyect-connection-check', version: '1.0.0' });
try {
  await client.connect(new StreamableHTTPClientTransport(new URL(url), {
    requestInit: { headers: { Authorization: `Bearer ${token}` } }
  }));
  const { tools } = await client.listTools();
  assert.equal(tools.length, 11);
  assert(tools.every(tool => tool.annotations?.readOnlyHint));
  const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(new Date());
  const period = { fechaInicio: process.env.MCP_FECHA_INICIO ?? date, fechaFin: process.env.MCP_FECHA_FIN ?? date };
  const check = async (name, args = {}) => {
    const reply = await client.callTool({ name, arguments: args }, undefined, { timeout: 120_000 });
    assert(!reply.isError, `Tool failed: ${name}`);
    return reply.structuredContent;
  };
  await check('plasyect_obtener_definiciones');
  const sync = await check('plasyect_consultar_sincronizacion');
  const summary = await check('plasyect_consultar_resumen', period);
  const pipeline = await check('plasyect_consultar_pipeline', period);
  assert.deepEqual(summary.wipSummary, pipeline.wipSummary);
  const lots = await check('plasyect_consultar_lotes', { ...period, limit: 2 });
  const orders = await check('plasyect_consultar_pedidos', { ...period, limit: 2 });
  const production = await check('plasyect_consultar_produccion', { ...period, limit: 2 });
  await check('plasyect_consultar_modelos', { ...period, limit: 2 });
  await check('plasyect_consultar_catalogos', { tipo: 'models', limit: 2 });
  await check('plasyect_consultar_movimientos', { ...period, limit: 2 });
  if (lots.items.length) await check('plasyect_consultar_lote', { id: lots.items[0].id, limit: 2 });
  await client.readResource({ uri: 'plasyect://definiciones' });
  await client.getPrompt({ name: 'presentacion_ejecutiva', arguments: period });
  let parity = 'not_requested';
  if (process.env.PLASYECT_API_URL) {
    const auth = await fetch(`${process.env.PLASYECT_API_URL}/api/auth/auto`, { method: 'POST' });
    assert(auth.ok, 'API auth failed');
    const { token: apiToken } = await auth.json();
    const response = await fetch(`${process.env.PLASYECT_API_URL}/api/erp/operativo?${new URLSearchParams(period)}`, {
      headers: { Authorization: `Bearer ${apiToken}` }
    });
    assert(response.ok, 'API comparison failed');
    const api = await response.json();
    assert.deepEqual(summary.wipSummary, api.wipSummary, 'WIP differs from dashboard API (if sync changed, retry after a stable snapshot)');
    assert.deepEqual(summary.stagePipeline.map(({ stageId, batches, pairs }) => ({ stageId, batches, pairs })),
      api.stagePipeline.map(({ stageId, batches, pairs }) => ({ stageId, batches, pairs })));
    parity = 'passed';
  }
  console.log(JSON.stringify({ url, tools: tools.map(tool => tool.name), period,
    lastSync: summary.meta.lastSync, syncStatus: sync.ultimaCorrida?.status ?? null,
    wipSummary: summary.wipSummary, lots: lots.total, orders: orders.total, productionRows: production.total,
    dashboardParity: parity, result: 'passed' }, null, 2));
} finally { await client.close(); }
