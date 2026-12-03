import { useState } from 'react';
import { LockKeyhole } from 'lucide-react';
import { useAuth } from './AuthContext';
import { accessErrorMessage, backendEnabled } from '../api/http';

export function LoginScreen() {
  const { login, sessionError } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return <main className="min-h-dvh bg-[#f8fafc] text-[#0f172a] flex items-center justify-center px-5 py-10">
    <section className="w-full max-w-md">
      <div className="mb-8 border-l-4 border-blue-600 pl-4"><p className="text-xs font-bold uppercase tracking-[0.22em] text-blue-700">Plasyect Intelligence</p><p className="mt-2 text-sm text-[#475569]">Control de producción</p></div>
      <form className="rounded-xl border border-[#e2e8f0] bg-white p-6 sm:p-8 shadow-sm space-y-5" onSubmit={async event => {
        event.preventDefault(); if (pending) return; setPending(true); setError(null);
        try { await login(username.trim(), password); } catch (cause) { setError(accessErrorMessage(cause)); } finally { setPending(false); }
      }}>
        <LockKeyhole className="h-6 w-6 text-blue-600" />
        <div><h1 className="text-2xl font-bold">Iniciar sesión</h1><p className="mt-2 text-sm text-[#475569]">Ingresa con la cuenta asignada por tu administrador.</p></div>
        <label className="block text-sm font-medium">Usuario<input autoFocus autoComplete="username" value={username} onChange={event => setUsername(event.target.value)} required maxLength={80} disabled={pending} className="mt-2 w-full rounded-md border border-[#cbd5e1] px-3 py-2.5 focus:outline-blue-600" /></label>
        <label className="block text-sm font-medium">Contraseña<input type="password" autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} required maxLength={128} disabled={pending} className="mt-2 w-full rounded-md border border-[#cbd5e1] px-3 py-2.5 focus:outline-blue-600" /></label>
        {(error || sessionError || !backendEnabled) && <p role="alert" className="text-sm text-red-700">{error || sessionError || 'El servicio de acceso no está configurado. Contacta al administrador.'}</p>}
        <button disabled={pending || !backendEnabled} className="w-full rounded-md bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50">{pending ? 'Iniciando sesión…' : 'Entrar'}</button>
        <p className="text-xs text-[#f8fafc]0">Para solicitar una cuenta o restablecer tu contraseña, contacta al administrador.</p>
      </form>
    </section>
  </main>;
}
