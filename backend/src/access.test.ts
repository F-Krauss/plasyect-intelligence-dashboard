import express from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Server } from 'node:http';
import jwt from 'jsonwebtoken';
import { AccessService } from './access-service.js';
import { MemoryAccessStore } from './access-store.js';
import { MemoryRepository } from './repository.js';
import { createRoutes } from './routes.js';
import { config } from './config.js';
import { ROLE_PERMISSION_DEFAULTS } from './access-policy.js';

const password = 'Local-test-password-2026!';
async function fixture() {
  const store = new MemoryAccessStore();
  const service = new AccessService(store);
  const admin = await service.initializeAdministrator('admin.local', password);
  return { store, service, admin };
}
describe('persistent identity and role policy', () => {
  it('hashes passwords, rejects duplicate names and never returns credential material', async () => {
    const { store, service, admin } = await fixture();
    const user = await service.createUser(admin.id, { username: 'operador', password, roles: ['LIDER_INYECCION'] });
    const saved = (await store.read()).users.find(item => item.id === user.id)!;
    expect(saved.passwordHash).toMatch(/^scrypt:/);
    expect(saved.passwordHash).not.toContain(password);
    expect(JSON.stringify(await service.listUsers(admin.id))).not.toMatch(/password|sessionVersion|lockedUntil/);
    await expect(service.createUser(admin.id, { username: 'OPERADOR', password, roles: ['SUPERVISOR_CALIDAD'] })).rejects.toMatchObject({ code: 'username_exists' });
    expect((await service.login('OPERADOR', password)).user.id).toBe(user.id);
    await expect(service.login('operador', 'incorrecta')).rejects.toMatchObject({ code: 'invalid_credentials' });
  });
  it('revokes tokens on logout, password reset and deactivation, and applies role edits immediately', async () => {
    const { service, admin } = await fixture();
    const user = await service.createUser(admin.id, { username: 'supervisor', password, roles: ['LIDER_INYECCION', 'SUPERVISOR_CALIDAD'] });
    const { token } = await service.login(user.username, password);
    expect((await service.authenticate(token)).permissions).toEqual(expect.arrayContaining(['inyeccion.view', 'calidad.view']));
    await service.updateRole(admin.id, 'LIDER_INYECCION', ['banda.view']);
    expect((await service.authenticate(token)).permissions).not.toContain('inyeccion.view');
    await service.updateUser(admin.id, user.id, { roles: ['LIDER_INYECCION'] });
    expect((await service.authenticate(token)).permissions).toEqual(['banda.view']);
    await service.logout(user.id);
    await expect(service.authenticate(token)).rejects.toMatchObject({ status: 401 });
    const relogin = await service.login(user.username, password);
    await service.updateUser(admin.id, user.id, { password: 'Changed-test-password!' });
    await expect(service.authenticate(relogin.token)).rejects.toMatchObject({ status: 401 });
    await expect(service.login(user.username, password)).rejects.toMatchObject({ status: 401 });
    const changed = await service.login(user.username, 'Changed-test-password!');
    await service.updateUser(admin.id, user.id, { active: false });
    await expect(service.authenticate(changed.token)).rejects.toMatchObject({ status: 401 });
    await expect(service.login(user.username, 'Changed-test-password!')).rejects.toMatchObject({ status: 401 });
  });
  it('keeps a usable administrator under concurrent changes and rolls back rejected writes', async () => {
    const { service, store, admin } = await fixture();
    await expect(service.updateUser(admin.id, admin.id, { active: false })).rejects.toMatchObject({ code: 'last_administrator' });
    await expect(service.updateRole(admin.id, 'DIRECTOR_GENERAL', [])).rejects.toMatchObject({ code: 'last_administrator' });
    expect((await store.read()).users[0].active).toBe(true);
    expect((await store.read()).rolePermissions.DIRECTOR_GENERAL).toEqual(ROLE_PERMISSION_DEFAULTS.DIRECTOR_GENERAL);
    const peer = await service.createUser(admin.id, { username: 'admin.peer', password, roles: ['DIRECTOR_GENERAL'] });
    await Promise.allSettled([service.updateUser(admin.id, peer.id, { active: false }), service.updateUser(peer.id, admin.id, { active: false })]);
    expect((await store.read()).users.filter(user => user.active)).toHaveLength(1);
  });
  it('prevents a user manager from resetting an administrator without permission management', async () => {
    const { service, admin } = await fixture();
    const manager = await service.createUser(admin.id, { username: 'users.manager', password, roles: ['LIDER_ADMINISTRACION'] });
    await service.updateUser(admin.id, manager.id, { permissionOverrides: { 'configuracion.manage_permissions': false } });
    await expect(service.updateUser(manager.id, admin.id, { password: 'Reset-admin-password!' })).rejects.toMatchObject({ status: 403 });
  });
  it('blocks administration by operational users and locks repeated failed logins', async () => {
    const { service, admin } = await fixture();
    const operator = await service.createUser(admin.id, { username: 'operator.test', password, roles: ['LIDER_INYECCION'] });
    await expect(service.listUsers(operator.id)).rejects.toMatchObject({ status: 403 });
    await expect(service.updateUser(operator.id, operator.id, { roles: ['DIRECTOR_GENERAL'] })).rejects.toMatchObject({ status: 403 });
    for (let attempt = 0; attempt < 10; attempt++) await expect(service.login(operator.username, 'wrong')).rejects.toMatchObject({ status: 401 });
    await expect(service.login(operator.username, password)).rejects.toMatchObject({ status: 401 });
    await service.updateUser(admin.id, operator.id, { password });
    await expect(service.login(operator.username, password)).resolves.toBeTruthy();
  }, 20000);
});
describe('protected HTTP workflow', () => {
  let server: Server, base: string, service: AccessService, adminId: string, adminToken: string, operatorToken: string;
  const api = async (path: string, token?: string, method = 'GET', body?: unknown) => fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  beforeAll(async () => {
    const setup = await fixture(); service = setup.service; adminId = setup.admin.id;
    adminToken = (await service.login('admin.local', password)).token;
    const user = await service.createUser(adminId, { username: 'operator.http', password, roles: ['LIDER_INYECCION'] });
    operatorToken = (await service.login(user.username, password)).token;
    const app = express(); app.use(express.json()); app.use(createRoutes(new MemoryRepository(), undefined, undefined, service));
    app.use(((error, _req, res, _next) => { res.status(500).json({ error: error.message }); }) as express.ErrorRequestHandler);
    server = app.listen(0, '127.0.0.1'); await new Promise<void>(resolve => server.on('listening', resolve));
    base = `http://127.0.0.1:${(server.address() as import('node:net').AddressInfo).port}`;
  });
  afterAll(async () => { await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); });
  it('requires credentials and rejects legacy, forged and expired tokens', async () => {
    expect((await api('/api/bootstrap')).status).toBe(401);
    expect((await api('/api/auth/auto', undefined, 'POST')).status).toBe(401);
    expect((await api('/api/auth/login', undefined, 'POST', { username: 'admin.local', password: 'wrong' })).status).toBe(401);
    const oldToken = jwt.sign({ role: 'DIRECTOR_GENERAL' }, config.JWT_SECRET, { subject: 'legacy@example.com', issuer: 'plasyect-api', audience: 'plasyect-dashboard' });
    expect((await api('/api/bootstrap', oldToken)).status).toBe(401);
    const expired = jwt.sign({ version: 1 }, config.JWT_SECRET, { subject: adminId, issuer: 'plasyect-api', audience: 'plasyect-dashboard', expiresIn: -1 });
    expect((await api('/api/auth/me', expired)).status).toBe(401);
    expect((await api('/api/auth/me', `${adminToken.slice(0, -10)}tampered`)).status).toBe(401);
  });
  it('denies direct admin and business writes even with manipulated request payloads', async () => {
    expect((await api('/api/admin/users', operatorToken)).status).toBe(403);
    expect((await api('/api/admin/users', operatorToken, 'POST', { username: 'intruder', password, roles: ['DIRECTOR_GENERAL'] })).status).toBe(403);
    expect((await api('/api/admin/roles/LIDER_INYECCION', operatorToken, 'PATCH', { permissions: ['configuracion.manage_users'] })).status).toBe(403);
    expect((await api('/api/orders', operatorToken, 'POST', { id: 'test', role: 'DIRECTOR_GENERAL' })).status).toBe(403);
    expect((await api('/api/orders/test', operatorToken, 'PATCH', { discountAuthorized: true })).status).toBe(403);
    expect((await api('/api/audits', operatorToken)).status).toBe(403);
  });
  it('creates users, validates roles/passwords and never exposes secrets', async () => {
    expect((await api('/api/admin/users', adminToken, 'POST', { username: 'short-password', password: 'short', roles: ['LIDER_INYECCION'] })).status).toBe(400);
    expect((await api('/api/admin/users', adminToken, 'POST', { username: 'invalid-role', password, roles: ['SUPERADMIN'] })).status).toBe(400);
    const response = await api('/api/admin/users', adminToken, 'POST', { username: 'new.account', password, roles: ['SUPERVISOR_CALIDAD'] });
    expect(response.status).toBe(201);
    expect(JSON.stringify(await response.json())).not.toContain('password');
    expect((await api('/api/auth/login', undefined, 'POST', { username: 'new.account', password })).status).toBe(200);
    const bootstrap = await (await api('/api/bootstrap', operatorToken)).json();
    expect(bootstrap.users).toEqual([]); expect(bootstrap.audits).toEqual([]);
  });
});
