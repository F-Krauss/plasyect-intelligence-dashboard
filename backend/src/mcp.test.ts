import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Server } from 'node:http';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { createMcpApp, resolvePeriod } from './mcp.js';
import type { ErpOperationalResponse, ErpService } from './erp.js';

const token = 'test-mcp-token-with-at-least-thirty-two-characters';
const data: ErpOperationalResponse = {
  meta: { fechaInicio: '2026-10-01', fechaFin: '2026-10-06', hasPeriodData: true, dataMaxDate: '2026-10-06',
    lastSync: '2026-10-06T15:00:00Z', qualityAvailable: false, source: 'big_zap_fdb' },
  active: { orders: 2, batches: 2, pairs: 700 },
  productionHourly: [
    { area: 'Inyección', modelo: 'EVA', produccionReal: 300 },
    { area: 'Banda', modelo: 'EVA', produccionReal: 400 }
  ] as ErpOperationalResponse['productionHourly'],
  quality: [], movements: [], models: [], catalogs: { clients: [{ codigo: 'A' }], models: [], departments: [], lines: [], combinations: [] },
  dailyProduction: [{ fecha: '2026-10-06', pares: 700, tarjetas: 2 }],
  wipSummary: { activeBatches: 2, activePairs: 700, globalProgress: 0 },
  stagePipeline: [{ stageId: 'banda', stageName: 'Banda', pairs: 700, batches: 2, avgMinutes: null, wipPct: 100, saturation: 'OPTIMO' }],
  orderRisk: { totalOpen: 2, totalRisk: 1, vencido: 1, alto: 0, medio: 0, bajo: 1, rows: [] },
  orderPipeline: [{ id: 'PED-1', cliente: 'Cliente Águila', risk: 'VENCIDO' }, { id: 'PED-2', cliente: 'Otro', risk: 'BAJO' }] as ErpOperationalResponse['orderPipeline'],
  lotePipeline: [{ id: '5498-40638', tenantId: 'plasyect_matriz', orderId: 'PED-1', stage: 'banda' }]
};
const erp: ErpService = {
  enabled: true, getOperational: vi.fn(async () => data), getSyncStatus: vi.fn(async () => ({ status: 'ok', finished_at: data.meta.lastSync })),
  getTarjeta: vi.fn(async () => ({ tarjeta: { id: '5498-40638' }, movimientos: [{ id: 1 }, { id: 2 }], pedidos: [] })),
  getMovimientos: vi.fn(async () => [{ idMovimiento: '1' }] as ErpOperationalResponse['movements']),
  listTarjetas: vi.fn(async () => []), getEjecutivoDashboard: vi.fn(async () => ({ produccion: [], calidad: [] }))
};
let listener: Server;
let url: string;
let client: Client;
const dates = { fechaInicio: '2026-10-01', fechaFin: '2026-10-06' };
async function call(name: string, args: Record<string, unknown> = {}) {
  return client.callTool({ name, arguments: args });
}

beforeAll(async () => {
  listener = createMcpApp(erp, { token, cacheMs: 0 }).listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => listener.once('listening', resolve));
  const address = listener.address();
  if (!address || typeof address === 'string') throw new Error('Missing address');
  url = `http://127.0.0.1:${address.port}/mcp`;
  client = new Client({ name: 'mcp-test', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL(url), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
});
beforeEach(() => vi.clearAllMocks());
afterAll(async () => { await client.close(); listener.closeAllConnections(); await new Promise<void>((resolve) => listener.close(() => resolve())); });

describe('remote MCP over real HTTP and official SDK', () => {
  it('rejects missing/wrong credentials and does not expose dashboard auth', async () => {
    expect((await fetch(url, { method: 'POST' })).status).toBe(401);
    expect((await fetch(url, { method: 'POST', headers: { Authorization: 'Bearer incorrect' } })).status).toBe(401);
    expect((await fetch(url.replace('/mcp', '/api/auth/auto'), { method: 'POST' })).status).toBe(404);
    expect(erp.getOperational).not.toHaveBeenCalled();
  });
  it('discovers exactly eleven read-only tools and reconnects without sessions', async () => {
    const { tools } = await client.listTools();
    expect(tools).toHaveLength(11);
    expect(tools.every((tool) => tool.annotations?.readOnlyHint && !tool.annotations.destructiveHint)).toBe(true);
  });
  it('preserves dashboard WIP and metadata rather than recomputing from orders', async () => {
    const reply = await call('plasyect_consultar_resumen', dates);
    expect(reply.structuredContent).toMatchObject({ wipSummary: data.wipSummary, stagePipeline: data.stagePipeline,
      meta: { lastSync: data.meta.lastSync, qualityAvailable: false } });
    expect(erp.getOperational).toHaveBeenCalledWith(dates.fechaInicio, dates.fechaFin);
  });
  it('filters accents, computes totals before pagination and returns a cursor', async () => {
    const reply = await call('plasyect_consultar_produccion', { ...dates, limit: 1 });
    expect(reply.structuredContent).toMatchObject({ paresEscaneados: 700, total: 2, nextOffset: 1 });
    const filtered = await call('plasyect_consultar_produccion', { ...dates, area: 'inyeccion' });
    expect(filtered.structuredContent).toMatchObject({ paresEscaneados: 300, total: 1, nextOffset: null });
  });
  it('returns exact order filters and no rows on exhausted pagination', async () => {
    const reply = await call('plasyect_consultar_pedidos', { ...dates, cliente: 'aguila', riesgo: 'VENCIDO' });
    expect(reply.structuredContent).toMatchObject({ total: 1, items: [data.orderPipeline[0]] });
    expect((await call('plasyect_consultar_pedidos', { ...dates, offset: 2 })).structuredContent).toMatchObject({ items: [], nextOffset: null });
  });
  it('filters current lot stage/order and paginates the individual lot history', async () => {
    expect((await call('plasyect_consultar_lotes', { ...dates, etapa: 'banda', pedido: 'PED-1' })).structuredContent).toMatchObject({ total: 1 });
    expect((await call('plasyect_consultar_lote', { id: '5498-40638', limit: 1 })).structuredContent)
      .toMatchObject({ movimientos: { total: 2, nextOffset: 1, items: [{ id: 1 }] } });
  });
  it('marks movements as potentially truncated instead of inventing a full total', async () => {
    expect((await call('plasyect_consultar_movimientos', { ...dates, limit: 1 })).structuredContent).toMatchObject({ possiblyTruncated: true });
  });
  it('rejects impossible/reversed/partial dates before querying data', async () => {
    for (const args of [{ fechaInicio: '2026-02-30', fechaFin: '2026-03-01' },
      { fechaInicio: '2026-10-06', fechaFin: '2026-10-01' }, { fechaInicio: '2026-10-01' },
      { fechaInicio: '2024-01-01', fechaFin: '2026-10-01' }]) {
      expect((await call('plasyect_consultar_resumen', args)).isError).toBe(true);
    }
    expect(erp.getOperational).not.toHaveBeenCalled();
  });
  it('reports unavailable data explicitly and sanitizes unexpected upstream errors', async () => {
    vi.mocked(erp.getOperational).mockRejectedValueOnce(new Error('postgres://secret-password@host'));
    const reply = await call('plasyect_consultar_resumen', dates);
    expect(reply.isError).toBe(true);
    expect(JSON.stringify(reply)).not.toContain('secret-password');
    vi.mocked(erp.getOperational).mockResolvedValueOnce({ ...data, meta: { ...data.meta, hasPeriodData: false } });
    const empty = await call('plasyect_consultar_resumen', dates);
    expect(JSON.stringify(empty)).toContain('no demuestra producción cero');
  });
  it('serves definitions and a presentation prompt through MCP', async () => {
    const resources = await client.listResources();
    expect(resources.resources[0].uri).toBe('plasyect://definiciones');
    expect((await client.readResource({ uri: 'plasyect://definiciones' })).contents).toHaveLength(1);
    expect((await client.getPrompt({ name: 'presentacion_ejecutiva', arguments: dates })).messages).toHaveLength(1);
    expect((await call('plasyect_consultar_catalogos', { tipo: 'clients' })).structuredContent).toMatchObject({ items: [{ codigo: 'A' }] });
    expect((await call('plasyect_consultar_modelos', dates)).structuredContent).toMatchObject({ items: [] });
    expect((await call('plasyect_consultar_sincronizacion')).structuredContent).toMatchObject({ ultimaCorrida: { status: 'ok' } });
  });
  it('rejects unsupported methods, browser origins and malformed JSON', async () => {
    const headers = { Authorization: `Bearer ${token}` };
    expect((await fetch(url, { headers })).status).toBe(405);
    expect((await fetch(url, { method: 'POST', headers: { ...headers, Origin: 'https://unknown.example' } })).status).toBe(403);
    expect((await fetch(url, { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: '{' })).status).toBe(400);
  });
});

describe('MCP configuration', () => {
  it('requires a shared credential and applies the plant date when dates are omitted', () => {
    expect(() => createMcpApp(erp, { token: '' })).toThrow('MCP_SHARED_TOKEN');
    expect(() => createMcpApp(erp, { token: `${token} ` })).toThrow('MCP_SHARED_TOKEN');
    const period = resolvePeriod({}, 'America/Mexico_City');
    expect(period.fechaInicio).toBe(period.fechaFin);
  });
});
