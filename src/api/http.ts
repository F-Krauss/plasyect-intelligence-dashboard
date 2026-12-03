const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');
const TOKEN_KEY = 'plasyect_session_token';
export const backendEnabled = Boolean(API_BASE_URL);
export const SESSION_ENDED_EVENT = 'plasyect-session-ended';
export class ApiError extends Error {
  constructor(public status: number, public code: string) { super(code); }
}
export function getSessionToken(): string | null { try { return sessionStorage.getItem(TOKEN_KEY); } catch { return null; } }
export function setSessionToken(token: string | null) {
  try { if (token) sessionStorage.setItem(TOKEN_KEY, token); else sessionStorage.removeItem(TOKEN_KEY); } catch { /* Memory-only sessions are handled by the provider. */ }
}
let memoryToken: string | null = getSessionToken();
export function saveSessionToken(token: string | null) { memoryToken = token; setSessionToken(token); }
export async function request<T>(path: string, options: RequestInit = {}, authenticated = true): Promise<T> {
  if (!backendEnabled) throw new ApiError(503, 'backend_unavailable');
  const headers = new Headers(options.headers);
  headers.set('Content-Type', 'application/json');
  if (authenticated) {
    if (!memoryToken) throw new ApiError(401, 'missing_token');
    headers.set('Authorization', `Bearer ${memoryToken}`);
  }
  const response = await fetch(`${API_BASE_URL}${path}`, { ...options, headers });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    if (response.status === 401 && authenticated) {
      saveSessionToken(null);
      window.dispatchEvent(new Event(SESSION_ENDED_EVENT));
    }
    throw new ApiError(response.status, body.error || 'request_failed');
  }
  return response.json() as Promise<T>;
}
export function accessErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return 'No se pudo conectar con el servidor. Intenta de nuevo.';
  const messages: Record<string, string> = {
    invalid_credentials: 'Usuario o contraseña incorrectos, o cuenta bloqueada temporalmente.',
    username_exists: 'Ya existe una cuenta con ese nombre de usuario.',
    last_administrator: 'Debe permanecer al menos un administrador activo con acceso a usuarios y permisos.',
    forbidden: 'Tu cuenta no tiene permiso para realizar esta acción.',
    validation_error: 'Revisa los datos: nombre de 3 a 80 caracteres, contraseña de 12 a 128 y al menos un rol.',
    too_many_attempts: 'Demasiados intentos. Espera un minuto antes de volver a intentar.',
    backend_unavailable: 'El servicio de acceso no está configurado. Contacta al administrador.'
  };
  return messages[error.code] || (error.status === 401 ? 'La sesión terminó. Inicia sesión de nuevo.' : 'No se pudo completar la operación. Intenta de nuevo.');
}
