import express from 'express';
import type { Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ZodError } from 'zod';
import { requireAuth } from './auth.js';
import { accessErrorHandler } from './access-routes.js';
import { AccessService } from './access-service.js';
import { MemoryAccessStore } from './access-store.js';
import { defaultUser } from './seed.js';
import { executiveGoalRoutes, executiveGoalBodySchema, executiveGoalRangeSchema, type ExecutiveDailyGoal, type ExecutiveGoalStore } from './executiveGoals.js';

describe('executive daily goal validation', () => {
  it('rejects invalid calendar dates, reversed ranges, fractions and negative goals', () => {
    expect(executiveGoalRangeSchema.safeParse({ fechaInicio: '2026-02-30', fechaFin: '2026-03-01' }).success).toBe(false);
    expect(executiveGoalRangeSchema.safeParse({ fechaInicio: '2026-11-06', fechaFin: '2026-11-05' }).success).toBe(false);
    for (const inyeccion of [-1, 1.5, 10000001, '3000']) expect(executiveGoalBodySchema.safeParse({ inyeccion, banda: 1000, version: 0 }).success).toBe(false);
    expect(executiveGoalBodySchema.safeParse({ inyeccion: 0, banda: 0, version: 0 }).success).toBe(true);
  });
});

describe('executive goal routes', () => {
  let server: Server;
  let base = '';
  const rows = new Map<string, ExecutiveDailyGoal>();
  const store: ExecutiveGoalStore = {
    async list(start, end) { return [...rows.values()].filter(row => row.fecha >= start && row.fecha <= end); },
    async save(fecha, body) {
      const previous = rows.get(fecha);
      if ((previous?.version ?? 0) !== body.version) return null;
      const row = { fecha, areas: { ...previous?.areas, ...body.areas }, inyeccion: body.inyeccion, banda: body.banda, version: body.version + 1, updatedAt: new Date().toISOString() };
      rows.set(fecha, row);
      return row;
    }
  };
  const service = new AccessService(new MemoryAccessStore());
  const tokens = new Map<string, string>();
  const token = (role = defaultUser.role) => tokens.get(role)!;
  const save = (fecha: string, body: unknown, role = defaultUser.role) => fetch(`${base}/${fecha}`, { method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token(role)}` }, body: JSON.stringify(body) });
  beforeAll(async () => {
    const password = 'Local-test-password-2026!';
    const admin = await service.initializeAdministrator('admin.goals', password);
    tokens.set('DIRECTOR_GENERAL', (await service.login(admin.username, password)).token);
    for (const role of ['LIDER_ADMINISTRACION', 'LIDER_INYECCION'] as const) {
      const user = await service.createUser(admin.id, { username: role, password, roles: [role] });
      tokens.set(role, (await service.login(user.username, password)).token);
    }
    const app = express();
    app.use(express.json(), requireAuth(service), executiveGoalRoutes(store));
    app.use(accessErrorHandler);
    app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => { res.status(error instanceof ZodError ? 400 : 500).json({ error: 'validation_error' }); });
    await new Promise<void>(resolve => { server = app.listen(0, '127.0.0.1', resolve); });
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  });
  afterAll(async () => { await new Promise<void>(resolve => server.close(() => resolve())); });
  it('requires authentication', async () => { expect((await fetch(`${base}?fechaInicio=2026-11-05&fechaFin=2026-11-05`)).status).toBe(401); });
  it('denies writes from non-management roles', async () => {
    expect((await save('2026-11-05', { inyeccion: 1, banda: 1, version: 0 }, 'LIDER_INYECCION')).status).toBe(403);
  });
  it('validates both date and numeric goals server-side', async () => {
    expect((await save('2026-02-30', { inyeccion: 1000, banda: 1000, version: 0 })).status).toBe(400);
    expect((await save('2026-11-05', { inyeccion: -1, banda: 1000, version: 0 })).status).toBe(400);
  });
  it('preserves other area goals across executive-only edits and validates unknown/negative areas', async () => {
    expect((await save('2026-11-03', { inyeccion: 12000, banda: 8000, areas: { calidad: 5000 }, version: 0 })).status).toBe(200);
    expect((await save('2026-11-03', { inyeccion: 15000, banda: 8000, version: 1 })).status).toBe(200);
    expect(rows.get('2026-11-03')?.areas).toEqual({ calidad: 5000 });
    expect((await save('2026-11-03', { inyeccion: 1, banda: 1, areas: { calidad: -1 }, version: 2 })).status).toBe(400);
    expect((await save('2026-11-03', { inyeccion: 1, banda: 1, areas: { invalid: 1 }, version: 2 })).status).toBe(400);
  });
  it('preserves separate dates and detects stale updates', async () => {
    expect((await save('2026-11-04', { inyeccion: 2000, banda: 1000, version: 0 })).status).toBe(200);
    expect((await save('2026-11-05', { inyeccion: 4000, banda: 3000, version: 0 }, 'LIDER_ADMINISTRACION')).status).toBe(200);
    expect((await save('2026-11-05', { inyeccion: 9999, banda: 9999, version: 0 })).status).toBe(409);
    const response = await fetch(`${base}?fechaInicio=2026-11-04&fechaFin=2026-11-05`, { headers: { Authorization: `Bearer ${token()}` } });
    const result = await response.json();
    expect(result.defaults).toEqual({ inyeccion: 3300, banda: 3300 });
    expect(result.days.map((day: ExecutiveDailyGoal) => day.inyeccion)).toEqual([2000, 4000]);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect((await save('2026-11-05', { inyeccion: 4200, banda: 3100, version: 1 })).status).toBe(200);
    expect(rows.get('2026-11-04')?.inyeccion).toBe(2000);
  });
});
