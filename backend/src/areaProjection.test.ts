import express from 'express';
import type { Server } from 'node:http';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { areaProjectionRoutes } from './areaProjection.js';
import { requireAuth } from './auth.js';
import { AccessService } from './access-service.js';
import { MemoryAccessStore } from './access-store.js';
import { DisabledErpService } from './erp.js';

let server: Server, base: string, token: string, userId: string, adminId: string, service: AccessService;
let queries = 0;
beforeAll(async () => {
  service = new AccessService(new MemoryAccessStore());
  const password = 'Local-test-password-2026!';
  adminId = (await service.initializeAdministrator('admin.projection', password)).id;
  const user = await service.createUser(adminId, { username:'operator.projection',password,roles:['LIDER_INYECCION'] });
  userId = user.id; token = (await service.login(user.username,password)).token;
  const erp = new DisabledErpService();
  const empty = await erp.getOperational('2026-11-05','2026-11-05');
  erp.getOperational = async () => { queries++; return { ...empty, productionHourly:[{area:'INYECCION', produccionReal:100}, {area:'BANDA',produccionReal:200}, {area:'ALMACEN_PT',produccionReal:74}] as typeof empty.productionHourly, areaStock:[{area:'INYECCION',pairs:500,batches:5},{area:'BANDA',pairs:600,batches:6},{area:'ALMACEN_PT',pairs:610,batches:55}] }; };
  const app = express(); app.use(requireAuth(service),areaProjectionRoutes(erp));
  server = app.listen(0,'127.0.0.1'); await new Promise<void>(r=>server.on('listening',r));
  base = `http://127.0.0.1:${(server.address() as {port:number}).port}`;
});
afterAll(async () => { await new Promise<void>(r=>server.close(()=>r())); });
const get = (path: string, auth = token) => fetch(base + path,{headers:auth?{Authorization:`Bearer ${auth}`}:{}});
it('requires a valid session and returns only specifically allowed projection areas',async()=>{
  expect((await get('/areas','')).status).toBe(401);
  expect(await (await get('/areas')).json()).toEqual(['inyeccion','banda']);
});
it('rejects a forbidden area before querying ERP and scopes successful output',async()=>{
  const before = queries;
  expect((await get('/projection/calidad')).status).toBe(403); expect(queries).toBe(before);
  const response=await get('/projection/inyeccion');const result=await response.json();
  expect(result.productionHourly).toEqual([{area:'INYECCION',produccionReal:100}]);
  expect(result.areaStock).toEqual([{area:'INYECCION',pairs:500,batches:5}]);
  expect(response.headers.get('cache-control')).toBe('no-store');
});
it('applies a revoked area permission immediately to an existing session',async()=>{
  await service.updateUser(adminId,userId,{permissionOverrides:{'produccion_area.project_inyeccion':false}});
  expect(await (await get('/areas')).json()).toEqual(['banda']);
  expect((await get('/projection/inyeccion')).status).toBe(403);
});
it('requires an independent permission for Almacén PT and returns only its movements', async () => {
  const before = queries;
  expect((await get('/projection/almacen_pt')).status).toBe(403);
  expect(queries).toBe(before);
  await service.updateUser(adminId, userId, {
    permissionOverrides: { 'produccion_area.project_almacen_pt': true }
  });
  const response = await get('/projection/almacen_pt');
  expect(response.status).toBe(200);
  const result = await response.json();
  expect(result.productionHourly).toEqual([{ area: 'ALMACEN_PT', produccionReal: 74 }]);
  expect(result.areaStock).toEqual([{ area: 'ALMACEN_PT', pairs: 610, batches: 55 }]);
});
