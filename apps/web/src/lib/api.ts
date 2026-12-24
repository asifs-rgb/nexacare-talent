export interface ApiError {
  code: string;
  message: string;
  details?: unknown;
}

const ACCESS_KEY = 'nexa.accessToken';
const REFRESH_KEY = 'nexa.refreshToken';

export const tokens = {
  access: () => localStorage.getItem(ACCESS_KEY),
  refresh: () => localStorage.getItem(REFRESH_KEY),
  set(access: string, refresh: string) {
    localStorage.setItem(ACCESS_KEY, access);
    localStorage.setItem(REFRESH_KEY, refresh);
  },
  clear() {
    localStorage.removeItem(ACCESS_KEY);
    localStorage.removeItem(REFRESH_KEY);
  },
};

export class ApiFailure extends Error {
  constructor(public status: number, public error: ApiError) {
    super(error.message);
  }
}

let refreshing: Promise<boolean> | null = null;

async function refreshSession(): Promise<boolean> {
  const refreshToken = tokens.refresh();
  if (!refreshToken) return false;
  const res = await fetch('/api/auth/refresh', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ refreshToken }),
  });
  if (!res.ok) return false;
  const body = await res.json();
  tokens.set(body.accessToken, body.refreshToken);
  return true;
}

export async function api<T>(path: string, init: RequestInit = {}, retry = true): Promise<T> {
  const headers = new Headers(init.headers);
  if (!(init.body instanceof FormData)) headers.set('content-type', 'application/json');
  const access = tokens.access();
  if (access) headers.set('authorization', `Bearer ${access}`);

  const res = await fetch(`/api${path}`, { ...init, headers });

  if (res.status === 401 && retry && tokens.refresh()) {
    refreshing = refreshing ?? refreshSession();
    const ok = await refreshing;
    refreshing = null;
    if (ok) return api<T>(path, init, false);
    tokens.clear();
    window.location.assign('/login');
  }

  if (!res.ok) {
    let error: ApiError = { code: 'HTTP_' + res.status, message: 'The request failed.' };
    try {
      const body = await res.json();
      if (body?.error) error = body.error;
    } catch {
      /* keep the fallback message */
    }
    throw new ApiFailure(res.status, error);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export const get = <T,>(p: string) => api<T>(p);
export const post = <T,>(p: string, body?: unknown) =>
  api<T>(p, { method: 'POST', body: body instanceof FormData ? body : JSON.stringify(body ?? {}) });
export const patch = <T,>(p: string, body?: unknown) => api<T>(p, { method: 'PATCH', body: JSON.stringify(body ?? {}) });
export const del = <T,>(p: string) => api<T>(p, { method: 'DELETE' });
