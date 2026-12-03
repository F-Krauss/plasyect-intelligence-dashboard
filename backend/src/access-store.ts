import { getPool } from './db.js';
import { hasDatabaseUrl } from './config.js';
import { ROLE_PERMISSION_DEFAULTS, type PermissionKey } from './access-policy.js';
import type { Role } from './domain.js';

export interface AccessUser {
  id: string;
  tenantId: 'plasyect_matriz';
  username: string;
  roles: Role[];
  permissionOverrides: Partial<Record<PermissionKey, boolean>>;
  active: boolean;
  passwordHash: string;
  sessionVersion: number;
  failedAttempts: number;
  lockedUntil: number;
}
export type PublicUser = Omit<AccessUser, 'passwordHash' | 'sessionVersion' | 'failedAttempts' | 'lockedUntil'>;
export interface AccessEvent { id: string; actorId: string; action: string; targetId: string; at: string }
export interface AccessState { users: AccessUser[]; rolePermissions: Record<Role, PermissionKey[]>; events: AccessEvent[] }
export interface AccessStore {
  read(): Promise<AccessState>;
  transaction<T>(change: (state: AccessState) => Promise<T> | T): Promise<T>;
}
export const emptyAccessState = (): AccessState => ({ users: [], rolePermissions: structuredClone(ROLE_PERMISSION_DEFAULTS), events: [] });

// Explicit injection for tests only. The application never falls back to memory.
export class MemoryAccessStore implements AccessStore {
  private state = emptyAccessState();
  private queue: Promise<unknown> = Promise.resolve();
  async read() { await this.queue; return structuredClone(this.state); }
  transaction<T>(change: (state: AccessState) => Promise<T> | T): Promise<T> {
    const task = this.queue.then(async () => {
      const draft = structuredClone(this.state);
      const result = await change(draft);
      this.state = draft;
      return structuredClone(result);
    });
    this.queue = task.catch(() => {});
    return task;
  }
}

export class PgAccessStore implements AccessStore {
  async read(): Promise<AccessState> {
    const client = await getPool().connect();
    try {
      await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
      const { state } = await this.load(client);
      await client.query('COMMIT');
      return state;
    } catch (error) { await client.query('ROLLBACK'); throw error; }
    finally { client.release(); }
  }
  private async load(client: import('pg').PoolClient): Promise<{ state: AccessState; savedRoles: Partial<Record<Role, PermissionKey[]>> }> {
    const users = await client.query<{ payload: AccessUser }>('SELECT payload FROM public.access_users ORDER BY lower(payload->>\'username\')');
    const roles = await client.query<{ role: Role; permissions: PermissionKey[] }>('SELECT role, permissions FROM public.access_roles');
    const state = emptyAccessState();
    state.users = users.rows.map(row => row.payload);
    for (const row of roles.rows) state.rolePermissions[row.role] = row.permissions;
    return { state, savedRoles: Object.fromEntries(roles.rows.map(row => [row.role, row.permissions])) };
  }
  async transaction<T>(change: (state: AccessState) => Promise<T> | T): Promise<T> {
    const client = await getPool().connect();
    try {
      await client.query('BEGIN');
      // Serializes administrative changes across all API instances, including the last-admin check.
      await client.query('SELECT pg_advisory_xact_lock(734021005)');
      const { state, savedRoles } = await this.load(client);
      const beforeUsers = new Map(state.users.map(user => [user.id, JSON.stringify(user)]));
      const beforeRoles = JSON.stringify(savedRoles);
      const result = await change(state);
      for (const user of state.users) {
        if (beforeUsers.get(user.id) === JSON.stringify(user)) continue;
        await client.query('INSERT INTO public.access_users (id, payload) VALUES ($1, $2) ON CONFLICT (id) DO UPDATE SET payload = EXCLUDED.payload, updated_at = now()', [user.id, user]);
      }
      if (beforeRoles !== JSON.stringify(state.rolePermissions)) {
        for (const [role, permissions] of Object.entries(state.rolePermissions)) {
          await client.query('INSERT INTO public.access_roles (role, permissions) VALUES ($1, $2) ON CONFLICT (role) DO UPDATE SET permissions = EXCLUDED.permissions, updated_at = now()', [role, JSON.stringify(permissions)]);
        }
      }
      for (const event of state.events) {
        await client.query('INSERT INTO public.access_events (id, payload) VALUES ($1, $2)', [event.id, event]);
      }
      await client.query('COMMIT');
      return result;
    } catch (error) { await client.query('ROLLBACK'); throw error; }
    finally { client.release(); }
  }
}

export function createAccessStore(): AccessStore {
  if (hasDatabaseUrl) return new PgAccessStore();
  const unavailable = async (): Promise<never> => { throw new Error('Access control requires DATABASE_URL and migration 010.'); };
  return { read: unavailable, transaction: unavailable };
}
