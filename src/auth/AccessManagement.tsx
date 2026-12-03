import { useEffect, useState } from 'react';
import type { AppUser, PermissionKey, Role } from '../types';
import { useAuth } from './AuthContext';
import { accessErrorMessage } from '../api/http';
import { ALL_PERMISSION_KEYS, PERMISSION_LABELS } from './permissions';

const ROLES: Role[] = ['DIRECTOR_GENERAL', 'LIDER_ADMINISTRACION', 'LIDER_INYECCION', 'SUPERVISOR_CALIDAD'];
const roleLabel = (role: Role) => role.replaceAll('_', ' ');
const inputClass = 'mt-1 w-full rounded-md border border-[#cbd5e1] bg-white px-3 py-2 text-sm text-[#0f172a] disabled:opacity-50';
const buttonClass = 'rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50';
export function AccessManagement({ tab }: { tab: 'usuarios' | 'permisos' }) {
  const { session, users, loadUsers, createUser, updateUser, updateRole } = useAuth();
  const canManageUsers = session!.permissions.includes('configuracion.manage_users');
  const canManagePermissions = session!.permissions.includes('configuracion.manage_permissions');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<AppUser | null>(null);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [roles, setRoles] = useState<Role[]>(['LIDER_INYECCION']);
  const [selectedRole, setSelectedRole] = useState<Role>('LIDER_INYECCION');
  const [permissions, setPermissions] = useState<PermissionKey[]>([]);
  const storedPermissions = JSON.stringify(session!.rolePermissions[selectedRole]);
  useEffect(() => { setPermissions(JSON.parse(storedPermissions)); }, [selectedRole, storedPermissions]);
  const reload = async () => {
    setLoading(true); setError(null);
    try { await loadUsers(); } catch (cause) { setError(accessErrorMessage(cause)); } finally { setLoading(false); }
  };
  useEffect(() => { if (canManageUsers || canManagePermissions) void reload(); else setLoading(false); }, [canManageUsers, canManagePermissions]);
  const reset = () => { setEditing(null); setUsername(''); setPassword(''); setRoles(['LIDER_INYECCION']); };
  const run = async (task: () => Promise<void>, message: string) => {
    if (pending) return; setPending(true); setError(null); setNotice(null);
    try { await task(); setNotice(message); } catch (cause) { setError(accessErrorMessage(cause)); } finally { setPending(false); }
  };
  const filteredUsers = users.filter(user => `${user.username} ${user.roles.map(roleLabel).join(' ')}`.toLowerCase().includes(search.toLowerCase()));
  if (!canManageUsers && !canManagePermissions) return <p role="status" className="rounded-lg border border-[#e2e8f0] bg-white p-5 text-sm text-[#475569]">Tu cuenta no tiene permiso para administrar usuarios o roles.</p>;
  return <section className="space-y-4 text-[#0f172a]" aria-label="Administración de acceso">
    {error && <div role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error} <button type="button" onClick={() => void reload()} className="ml-2 underline">Volver a cargar</button></div>}
    {notice && <p role="status" className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
    {tab === 'usuarios' ? <div className="grid items-start gap-5 xl:grid-cols-[minmax(260px,340px)_1fr]">
      <form className="space-y-4 rounded-lg border border-[#e2e8f0] bg-white p-5" onSubmit={event => {
        event.preventDefault();
        void run(async () => {
          if (editing) await updateUser(editing.id, { ...(canManageUsers ? { username: username.trim(), ...(password ? { password } : {}) } : {}), ...(canManagePermissions ? { roles } : {}) });
          else await createUser({ username: username.trim(), password, roles });
          reset();
        }, editing ? 'Usuario actualizado.' : 'Usuario creado. Ya puede iniciar sesión.');
      }}>
        <h2 className="text-base font-bold">{editing ? 'Editar usuario' : 'Crear usuario'}</h2>
        <label className="block text-sm font-medium">Usuario<input value={username} onChange={event => setUsername(event.target.value)} required minLength={3} maxLength={80} autoComplete="off" disabled={pending || !canManageUsers} className={inputClass} /></label>
        <label className="block text-sm font-medium">{editing ? 'Nueva contraseña (opcional)' : 'Contraseña inicial'}<input type="password" value={password} onChange={event => setPassword(event.target.value)} required={!editing} minLength={12} maxLength={128} autoComplete="new-password" disabled={pending || !canManageUsers} className={inputClass} /></label>
        <p className="text-xs text-[#f8fafc]0">De 12 a 128 caracteres. {editing ? 'Déjala vacía para conservarla. Al cambiarla se cierran las sesiones de la cuenta.' : 'Compártela con el usuario por un medio seguro.'}</p>
        <fieldset className="space-y-2" disabled={pending || !canManagePermissions}><legend className="mb-2 text-sm font-semibold">Roles asignados</legend>
          {ROLES.map(role => <label key={role} className="flex items-center gap-2 text-xs"><input type="checkbox" checked={roles.includes(role)} onChange={() => setRoles(current => current.includes(role) ? current.filter(item => item !== role) : [...current, role])} />{roleLabel(role)}</label>)}
        </fieldset>
        {!roles.length && <p role="alert" className="text-xs text-red-700">Selecciona al menos un rol.</p>}
        <div className="flex flex-wrap gap-2"><button className={buttonClass} disabled={pending || !roles.length || (!editing && (!canManageUsers || !canManagePermissions))}>{pending ? 'Guardando…' : editing ? 'Guardar usuario' : 'Crear usuario'}</button>{editing && <button type="button" onClick={reset} disabled={pending} className="px-3 py-2 text-sm text-[#475569] underline">Cancelar</button>}</div>
      </form>
      <div className="min-w-0 rounded-lg border border-[#e2e8f0] bg-white">
        <div className="border-b border-[#e2e8f0] p-4"><h2 className="text-base font-bold">Usuarios <span className="text-sm font-normal text-[#f8fafc]0">({users.length})</span></h2><label className="mt-3 block text-sm">Buscar usuario o rol<input type="search" value={search} onChange={event => setSearch(event.target.value)} className={inputClass} /></label></div>
        {loading ? <p role="status" className="p-5 text-sm text-[#475569]">Cargando usuarios…</p> : <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="bg-[#f8fafc] text-xs text-[#475569]"><tr><th className="p-3">Usuario</th><th className="p-3">Roles</th><th className="p-3">Estado</th><th className="p-3">Acciones</th></tr></thead><tbody className="divide-y divide-slate-100">
          {filteredUsers.map(user => <tr key={user.id}><td className="p-3 font-medium">{user.username}{user.id === session!.user.id && <span className="ml-2 text-xs text-[#f8fafc]0">Tú</span>}</td><td className="p-3 text-xs leading-5">{user.roles.map(roleLabel).join(', ')}</td><td className="p-3"><span className={user.active ? 'text-emerald-700' : 'text-[#f8fafc]0'}>{user.active ? 'Activo' : 'Inactivo'}</span></td><td className="p-3"><div className="flex flex-wrap gap-3"><button disabled={pending} className="text-blue-700 underline disabled:opacity-50" aria-label={`Editar ${user.username}`} onClick={() => { setEditing(user); setUsername(user.username); setPassword(''); setRoles(user.roles); setError(null); setNotice(null); }}>Editar</button><button disabled={pending || !canManageUsers} className="text-[#475569] underline disabled:opacity-50" aria-label={`${user.active ? 'Desactivar' : 'Activar'} ${user.username}`} onClick={() => void run(() => updateUser(user.id, { active: !user.active }), user.active ? 'Cuenta desactivada. Sus sesiones quedaron revocadas.' : 'Cuenta activada.')}>{user.active ? 'Desactivar' : 'Activar'}</button></div></td></tr>)}
          {!filteredUsers.length && <tr><td colSpan={4} className="p-5 text-[#f8fafc]0">{search ? 'No hay usuarios que coincidan con la búsqueda.' : 'No hay usuarios disponibles.'}</td></tr>}
        </tbody></table></div>}
      </div>
    </div> : <div className="rounded-lg border border-[#e2e8f0] bg-white p-4 sm:p-5 space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4"><label className="block text-sm font-semibold">Rol<select value={selectedRole} onChange={event => setSelectedRole(event.target.value as Role)} disabled={pending} className={inputClass}>{ROLES.map(role => <option key={role} value={role}>{roleLabel(role)}</option>)}</select></label><button disabled={pending || !canManagePermissions || JSON.stringify([...permissions].sort()) === JSON.stringify([...session!.rolePermissions[selectedRole]].sort())} className={buttonClass} onClick={() => void run(() => updateRole(selectedRole, permissions), 'Permisos del rol guardados. Se aplican a todos sus usuarios.')}>{pending ? 'Guardando…' : 'Guardar permisos del rol'}</button></div>
      <p className="text-sm text-[#475569]">Los usuarios con varios roles reciben la unión de sus permisos. Los cambios se aplican a sus siguientes solicitudes.</p>
      <div className="grid gap-x-6 gap-y-2 sm:grid-cols-2 xl:grid-cols-3">{ALL_PERMISSION_KEYS.map(permission => <label key={permission} className="flex items-center gap-3 border-b border-[#f1f5f9] py-3 text-sm"><input type="checkbox" checked={permissions.includes(permission)} disabled={pending || !canManagePermissions} onChange={() => setPermissions(current => current.includes(permission) ? current.filter(item => item !== permission) : [...current, permission])} /><span>{PERMISSION_LABELS[permission]}</span></label>)}</div>
    </div>}
  </section>;
}
