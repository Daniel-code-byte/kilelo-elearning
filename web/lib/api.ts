'use client';

export const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api';

export type Role = 'SUPER_ADMIN' | 'ADMIN' | 'PRINCIPAL' | 'TEACHER' | 'BURSAR' | 'PARENT' | 'STUDENT';
export type Session = { token: string; user: { id: string; name: string; role: Role; email?: string | null; schoolId: string | null }; school?: { id: string; name: string; code: string } | null };

const KEY = 'kilelo.session';

export function getSession(): Session | null {
  if (typeof window === 'undefined') return null;
  try { return JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { return null; }
}
export function setSession(s: Session | null) {
  try { s ? localStorage.setItem(KEY, JSON.stringify(s)) : localStorage.removeItem(KEY); } catch { /* storage unavailable */ }
}

export class ApiError extends Error {
  constructor(public status: number, message: string, public details?: unknown) { super(message); }
}

function headers(json = true): HeadersInit {
  const s = getSession();
  const h: Record<string, string> = {};
  if (json) h['Content-Type'] = 'application/json';
  if (s?.token) h.Authorization = `Bearer ${s.token}`;
  const actAs = typeof window !== 'undefined' ? sessionStorage.getItem('kilelo.actAs') : null;
  if (actAs) h['x-school-id'] = actAs;
  return h;
}

async function handle<T>(r: Response): Promise<T> {
  if (r.status === 401 && typeof window !== 'undefined' && !location.pathname.startsWith('/login')) {
    setSession(null);
    location.href = '/login';
  }
  const text = await r.text();
  const data = text ? JSON.parse(text) : null;
  if (!r.ok) {
    const msg = data?.errors?.length ? data.errors.map((e: any) => `${e.path}: ${e.message}`).join(', ') : (Array.isArray(data?.message) ? data.message.join(', ') : data?.message) ?? r.statusText;
    throw new ApiError(r.status, msg, data);
  }
  return data as T;
}

export const api = {
  get: <T = any>(path: string) => fetch(API + path, { headers: headers() }).then((r) => handle<T>(r)),
  post: <T = any>(path: string, body?: unknown) => fetch(API + path, { method: 'POST', headers: headers(), body: JSON.stringify(body ?? {}) }).then((r) => handle<T>(r)),
  patch: <T = any>(path: string, body?: unknown) => fetch(API + path, { method: 'PATCH', headers: headers(), body: JSON.stringify(body ?? {}) }).then((r) => handle<T>(r)),
  put: <T = any>(path: string, body?: unknown) => fetch(API + path, { method: 'PUT', headers: headers(), body: JSON.stringify(body ?? {}) }).then((r) => handle<T>(r)),
  del: <T = any>(path: string) => fetch(API + path, { method: 'DELETE', headers: headers() }).then((r) => handle<T>(r)),
  upload: <T = any>(path: string, file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return fetch(API + path, { method: 'POST', headers: headers(false), body: fd }).then((r) => handle<T>(r));
  },
  /** Opens an authenticated PDF/XLSX in a new tab (or downloads it). */
  async open(path: string, filename?: string) {
    const r = await fetch(API + path, { headers: headers(false) });
    if (!r.ok) { const t = await r.text(); throw new ApiError(r.status, (() => { try { return JSON.parse(t).message; } catch { return t; } })()); }
    const blob = await r.blob();
    const url = URL.createObjectURL(blob);
    if (filename) {
      const a = document.createElement('a');
      a.href = url; a.download = filename; a.click();
    } else window.open(url, '_blank');
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  },
};

export const kes = (n: number | null | undefined) => `KES ${Math.round(n ?? 0).toLocaleString('en-KE')}`;
export const fmtDate = (d: string | Date | null | undefined) => (d ? new Date(d).toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
export const todayKE = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);
export const isStaff = (r?: Role) => !!r && ['SUPER_ADMIN', 'ADMIN', 'PRINCIPAL', 'TEACHER', 'BURSAR'].includes(r);
export const isManager = (r?: Role) => !!r && ['SUPER_ADMIN', 'ADMIN', 'PRINCIPAL'].includes(r);
