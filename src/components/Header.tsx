import { useState } from 'react';
import { Bell, LogOut, Menu } from 'lucide-react';
import { useDashboard } from '../context/DashboardContext';
import { useAuth } from '../auth/AuthContext';
import { accessErrorMessage } from '../api/http';
interface HeaderProps { onMenuClick: () => void; title: string }
export function Header({ onMenuClick, title }: HeaderProps) {
  const { currentUser, exchangeRate, offlineQueue } = useDashboard();
  const { logout } = useAuth();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return <header className="relative z-30 flex h-16 shrink-0 items-center justify-between gap-2 border-b border-[#e2e8f0] bg-white px-3 md:gap-4 md:px-6">
    <button onClick={onMenuClick} className="shrink-0 rounded-lg p-2 text-[#475569] hover:bg-[#f1f5f9] md:hidden" aria-label="Abrir menú"><Menu className="h-5 w-5" /></button>
    <h1 className="min-w-0 flex-1 line-clamp-2 text-xs font-bold leading-tight text-[#0f172a] sm:text-sm md:truncate md:text-base" title={title}>{title}</h1>
    <div className="hidden shrink-0 text-right leading-tight sm:block" title="Tipo de cambio manual: pesos mexicanos por dólar"><div className="font-mono text-[9px] text-[#f8fafc]0">MXN/USD</div><div className="text-xs font-semibold tabular-nums text-emerald-700">$1 USD = {exchangeRate} MXN</div></div>
    {offlineQueue.length > 0 && <div title={`${offlineQueue.length} acciones pendientes de sincronizar`} className="relative p-2 text-amber-600"><Bell className="h-4 w-4" /><span className="absolute right-0 top-0 h-2 w-2 rounded-full bg-amber-500" /></div>}
    <div className="hidden max-w-64 border-l border-[#e2e8f0] pl-4 text-right sm:block"><p className="truncate text-xs font-bold text-[#0f172a]">{currentUser.username}</p><p className="text-[9px] text-blue-700">{currentUser.roles?.map(role => role.replaceAll('_', ' ')).join(', ')}</p></div>
    <button aria-label="Cerrar sesión" title="Cerrar sesión" disabled={pending} className="flex shrink-0 items-center gap-2 rounded-md border border-[#e2e8f0] px-2 py-2 text-xs text-[#475569] hover:bg-[#f8fafc] disabled:opacity-50" onClick={async () => { setPending(true); setError(null); try { await logout(); } catch (cause) { setError(accessErrorMessage(cause)); } finally { setPending(false); } }}><LogOut className="h-4 w-4" /><span className="hidden lg:inline">{pending ? 'Cerrando…' : 'Cerrar sesión'}</span></button>
    {error && <p role="alert" className="absolute right-3 top-full max-w-sm rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-700">{error}</p>}
  </header>;
}
