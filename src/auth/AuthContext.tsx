import React, { createContext, useContext, useEffect, useState } from 'react';
import type { AppUser, PermissionKey, Role } from '../types';
import { request, saveSessionToken, getSessionToken, SESSION_ENDED_EVENT, ApiError } from '../api/http';
import { removeStoredItem } from '../utils/storage';
import { clearDashboardCache } from '../api/dashboardApi';

export interface AuthSession { user: AppUser; permissions: PermissionKey[]; rolePermissions: Record<Role, PermissionKey[]> }
export interface UserInput { username: string; password: string; roles: Role[] }
export type UserUpdates = Partial<Pick<AppUser, 'username' | 'roles' | 'active' | 'permissionOverrides'>> & { password?: string };
interface AuthContextValue {
  session: AuthSession | null;
  loading: boolean;
  sessionError: string | null;
  users: AppUser[];
  login: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshSession: () => Promise<void>;
  loadUsers: () => Promise<void>;
  createUser: (input: UserInput) => Promise<void>;
  updateUser: (id: string, updates: UserUpdates) => Promise<void>;
  updateRole: (role: Role, permissions: PermissionKey[]) => Promise<void>;
}
const AuthContext = createContext<AuthContextValue | null>(null);
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [users, setUsers] = useState<AppUser[]>([]);
  const clear = () => { saveSessionToken(null); clearDashboardCache(); setSession(null); setUsers([]); };
  const refreshSession = async () => {
    try { setSession(await request<AuthSession>('/api/auth/me')); setSessionError(null); }
    catch (error) { if (error instanceof ApiError && error.status === 401) clear(); throw error; }
  };
  useEffect(() => {
    // Remove legacy browser identities and plaintext demo credentials.
    for (const key of ['plasyect_api_token', 'plasyect_user', 'plasyect_config_users']) removeStoredItem(key);
    let active = true;
    if (getSessionToken()) {
      request<AuthSession>('/api/auth/me').then(value => { if (active) setSession(value); })
        .catch(() => { if (active) clear(); }).finally(() => { if (active) setLoading(false); });
    } else setLoading(false);
    const expired = () => { clear(); setSessionError('La sesión terminó. Inicia sesión de nuevo.'); };
    window.addEventListener(SESSION_ENDED_EVENT, expired);
    return () => { active = false; window.removeEventListener(SESSION_ENDED_EVENT, expired); };
  }, []);
  useEffect(() => {
    if (!session) return;
    const refresh = () => { if (document.visibilityState === 'visible') void refreshSession().catch(() => {}); };
    window.addEventListener('focus', refresh);
    const timer = window.setInterval(refresh, 60_000);
    return () => { window.removeEventListener('focus', refresh); window.clearInterval(timer); };
  }, [session?.user.id]);
  const loadUsers = async () => { setUsers(await request<AppUser[]>('/api/admin/users')); };
  const refreshAfterChange = async () => {
    try {
      const next = await request<AuthSession>('/api/auth/me');
      setSession(next);
      if (next.permissions.includes('configuracion.manage_users') || next.permissions.includes('configuracion.manage_permissions')) await loadUsers();
      else setUsers([]);
    } catch (error) { if (!(error instanceof ApiError && error.status === 401)) throw error; }
  };
  return <AuthContext.Provider value={{ session, loading, sessionError, users, refreshSession, loadUsers,
    login: async (username, password) => {
      const data = await request<AuthSession & { token: string }>('/api/auth/login', { method: 'POST', body: JSON.stringify({ username, password }) }, false);
      saveSessionToken(data.token); clearDashboardCache(); setSession(data); setSessionError(null);
    },
    logout: async () => { await request('/api/auth/logout', { method: 'POST', body: '{}' }); clear(); setSessionError(null); },
    createUser: async input => { await request('/api/admin/users', { method: 'POST', body: JSON.stringify(input) }); await refreshAfterChange(); },
    updateUser: async (id, updates) => { await request(`/api/admin/users/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(updates) }); await refreshAfterChange(); },
    updateRole: async (role, permissions) => { await request(`/api/admin/roles/${encodeURIComponent(role)}`, { method: 'PATCH', body: JSON.stringify({ permissions }) }); await refreshAfterChange(); }
  }}>{children}</AuthContext.Provider>;
}
export function useAuth() { const value = useContext(AuthContext); if (!value) throw new Error('AuthProvider required'); return value; }
