import { randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { config } from './config.js';
import { ALL_PERMISSION_KEYS, ROLES, type PermissionKey } from './access-policy.js';
import { createAccessStore, type AccessState, type AccessStore, type AccessUser, type PublicUser } from './access-store.js';
import type { Role } from './domain.js';

export class AccessError extends Error {
  constructor(public status: number, public code: string) { super(code); }
}
const passwordSchema = z.string().min(12).max(128);
const usernameSchema = z.string().trim().min(3).max(80).regex(/^[\p{L}\p{N} ._@-]+$/u);
const rolesSchema = z.array(z.enum(ROLES)).min(1).max(ROLES.length).transform(values => [...new Set(values)]);
const overridesSchema = z.partialRecord(z.enum(ALL_PERMISSION_KEYS), z.boolean());
export const loginSchema = z.object({ username: usernameSchema, password: z.string().min(1).max(128) }).strict();
export const createUserSchema = z.object({ username: usernameSchema, password: passwordSchema, roles: rolesSchema }).strict();
export const updateUserSchema = z.object({ username: usernameSchema.optional(), password: passwordSchema.optional(), roles: rolesSchema.optional(), active: z.boolean().optional(), permissionOverrides: overridesSchema.optional() }).strict().refine(body => Object.keys(body).length > 0);
export const rolePermissionsSchema = z.object({ permissions: z.array(z.enum(ALL_PERMISSION_KEYS)).max(ALL_PERMISSION_KEYS.length).transform(values => [...new Set(values)]) }).strict();
export type UserUpdate = z.infer<typeof updateUserSchema>;

function derive(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) => scrypt(password, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (error, key) => error ? reject(error) : resolve(key)));
}
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString('hex');
  return `scrypt:${salt}:${(await derive(password, salt)).toString('hex')}`;
}
async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [algorithm, salt, hash] = stored.split(':');
  if (algorithm !== 'scrypt' || !salt || !hash) return false;
  const expected = Buffer.from(hash, 'hex');
  const actual = await derive(password, salt);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
export function publicUser(user: AccessUser): PublicUser {
  const { passwordHash: _hash, sessionVersion: _version, failedAttempts: _attempts, lockedUntil: _lock, ...safe } = user;
  return safe;
}
export function effectivePermissions(user: Pick<PublicUser, 'roles' | 'permissionOverrides' | 'active'>, state: Pick<AccessState, 'rolePermissions'>): PermissionKey[] {
  if (!user.active) return [];
  const permissions = new Set(user.roles.flatMap(role => state.rolePermissions[role] ?? []));
  for (const [key, allowed] of Object.entries(user.permissionOverrides)) {
    if (allowed) permissions.add(key as PermissionKey);
    else permissions.delete(key as PermissionKey);
  }
  return [...permissions];
}
const ADMIN_PERMISSIONS: PermissionKey[] = ['configuracion.view', 'configuracion.manage_users', 'configuracion.manage_permissions'];
function preserveAdministrator(state: AccessState) {
  if (!state.users.some(user => ADMIN_PERMISSIONS.every(key => effectivePermissions(user, state).includes(key)))) {
    throw new AccessError(409, 'last_administrator');
  }
}
function actorWithPermission(state: AccessState, actorId: string, permission: PermissionKey) {
  const actor = state.users.find(user => user.id === actorId && user.active);
  if (!actor || !effectivePermissions(actor, state).includes(permission)) throw new AccessError(403, 'forbidden');
  return actor;
}
function event(state: AccessState, actorId: string, action: string, targetId: string) {
  state.events.push({ id: randomUUID(), actorId, action, targetId, at: new Date().toISOString() });
}
export class AccessService {
  constructor(public readonly store: AccessStore = createAccessStore()) {
    if (config.NODE_ENV === 'production' && (config.JWT_SECRET === 'dev-only-change-me' || config.JWT_SECRET.length < 32)) {
      throw new Error('Production API requires a JWT_SECRET of at least 32 characters.');
    }
  }
  private issueToken(user: AccessUser) {
    return jwt.sign({ version: user.sessionVersion }, config.JWT_SECRET, { subject: user.id, expiresIn: '12h', issuer: 'plasyect-api', audience: 'plasyect-dashboard', algorithm: 'HS256' });
  }
  async login(username: string, password: string) {
    const result = await this.store.transaction(async state => {
      const user = state.users.find(item => item.username.toLowerCase() === username.toLowerCase());
      // Equal-cost hashing for unknown names. No seeded user or public signup.
      const valid = user ? await verifyPassword(password, user.passwordHash) : (await derive(password, 'unknown-user-dummy-salt'), false);
      if (!user || !user.active || !valid || user.lockedUntil > Date.now()) {
        if (user && user.lockedUntil <= Date.now()) {
          user.failedAttempts = user.lockedUntil ? 1 : user.failedAttempts + 1;
          user.lockedUntil = user.failedAttempts >= 10 ? Date.now() + 15 * 60_000 : 0;
        }
        return null;
      }
      user.failedAttempts = 0;
      user.lockedUntil = 0;
      event(state, user.id, 'LOGIN', user.id);
      return { token: this.issueToken(user), user: publicUser(user), permissions: effectivePermissions(user, state), rolePermissions: state.rolePermissions };
    });
    if (!result) throw new AccessError(401, 'invalid_credentials');
    return result;
  }
  async authenticate(token: string) {
    let payload: jwt.JwtPayload;
    try {
      const decoded = jwt.verify(token, config.JWT_SECRET, { issuer: 'plasyect-api', audience: 'plasyect-dashboard', algorithms: ['HS256'] });
      if (typeof decoded === 'string' || typeof decoded.sub !== 'string' || typeof decoded.version !== 'number') throw new Error();
      payload = decoded;
    } catch { throw new AccessError(401, 'invalid_token'); }
    const state = await this.store.read();
    const user = state.users.find(item => item.id === payload.sub && item.active && item.sessionVersion === payload.version);
    if (!user) throw new AccessError(401, 'invalid_token');
    return { user: publicUser(user), permissions: effectivePermissions(user, state), rolePermissions: state.rolePermissions };
  }
  async logout(userId: string) {
    await this.store.transaction(state => {
      const user = state.users.find(item => item.id === userId);
      if (user) { user.sessionVersion++; event(state, userId, 'LOGOUT_ALL_SESSIONS', userId); }
    });
  }
  async listUsers(actorId: string) {
    const state = await this.store.read();
    const actor = state.users.find(user => user.id === actorId && user.active);
    if (!actor) throw new AccessError(403, 'forbidden');
    const permissions = effectivePermissions(actor, state);
    if (!permissions.includes('configuracion.manage_users') && !permissions.includes('configuracion.manage_permissions')) throw new AccessError(403, 'forbidden');
    return state.users.map(publicUser);
  }
  async createUser(actorId: string, body: z.infer<typeof createUserSchema>) {
    const passwordHash = await hashPassword(body.password);
    return this.store.transaction(state => {
      actorWithPermission(state, actorId, 'configuracion.manage_users');
      // Assigning roles is a permission change, and requires both capabilities.
      actorWithPermission(state, actorId, 'configuracion.manage_permissions');
      if (state.users.some(user => user.username.toLowerCase() === body.username.toLowerCase())) throw new AccessError(409, 'username_exists');
      const user: AccessUser = { id: randomUUID(), tenantId: 'plasyect_matriz', username: body.username, passwordHash, roles: body.roles, active: true, permissionOverrides: {}, sessionVersion: 1, failedAttempts: 0, lockedUntil: 0 };
      state.users.push(user);
      event(state, actorId, 'USER_CREATED', user.id);
      return publicUser(user);
    });
  }
  async updateUser(actorId: string, userId: string, updates: UserUpdate) {
    const passwordHash = updates.password === undefined ? undefined : await hashPassword(updates.password);
    return this.store.transaction(state => {
      if (updates.username !== undefined || passwordHash !== undefined || updates.active !== undefined) actorWithPermission(state, actorId, 'configuracion.manage_users');
      if (updates.roles !== undefined || updates.permissionOverrides !== undefined) actorWithPermission(state, actorId, 'configuracion.manage_permissions');
      const user = state.users.find(item => item.id === userId);
      if (!user) throw new AccessError(404, 'not_found');
      const actor = state.users.find(item => item.id === actorId)!;
      if (effectivePermissions(user, state).some(key => key === 'configuracion.manage_users' || key === 'configuracion.manage_permissions') && !effectivePermissions(actor, state).includes('configuracion.manage_permissions')) throw new AccessError(403, 'forbidden');
      if (updates.username && state.users.some(item => item.id !== userId && item.username.toLowerCase() === updates.username!.toLowerCase())) throw new AccessError(409, 'username_exists');
      const { password: _password, ...safeUpdates } = updates;
      Object.assign(user, safeUpdates);
      if (passwordHash) { user.passwordHash = passwordHash; user.failedAttempts = 0; user.lockedUntil = 0; }
      if (passwordHash || updates.active === false) user.sessionVersion++;
      preserveAdministrator(state);
      event(state, actorId, passwordHash ? 'USER_PASSWORD_CHANGED' : 'USER_UPDATED', userId);
      return publicUser(user);
    });
  }
  async updateRole(actorId: string, role: Role, permissions: PermissionKey[]) {
    return this.store.transaction(state => {
      actorWithPermission(state, actorId, 'configuracion.manage_permissions');
      state.rolePermissions[role] = permissions;
      preserveAdministrator(state);
      event(state, actorId, 'ROLE_PERMISSIONS_UPDATED', role);
      return state.rolePermissions;
    });
  }
  async initializeAdministrator(username: string, password: string) {
    const body = createUserSchema.parse({ username, password, roles: ['DIRECTOR_GENERAL'] });
    const passwordHash = await hashPassword(body.password);
    return this.store.transaction(state => {
      if (state.users.length) throw new AccessError(409, 'already_initialized');
      const user: AccessUser = { id: randomUUID(), tenantId: 'plasyect_matriz', username: body.username, passwordHash, roles: body.roles, permissionOverrides: {}, active: true, sessionVersion: 1, failedAttempts: 0, lockedUntil: 0 };
      state.users.push(user);
      event(state, user.id, 'ACCESS_INITIALIZED', user.id);
      return publicUser(user);
    });
  }
}
