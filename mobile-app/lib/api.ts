/**
 * CODED FIT API client. One place for base URL, auth header, timeouts and
 * error shape, so screens only deal with data or an ApiError.
 */
import { Platform } from 'react-native';
import { getToken } from './storage';

function resolveBase(): string {
  const env = process.env.EXPO_PUBLIC_API_BASE;
  if (env) return env.replace(/\/$/, '');
  if (process.env.EXPO_PUBLIC_WEB_BASE) return process.env.EXPO_PUBLIC_WEB_BASE.replace(/\/$/, '') + '/api';
  if (!__DEV__) throw new Error('A release requires a configured HTTPS store.');
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    return `${window.location.protocol}//${window.location.hostname}:5000/api`;
  }
  // Android emulator reaches the host machine through 10.0.2.2.
  return Platform.OS === 'android' ? 'http://10.0.2.2:5000/api' : 'http://localhost:5000/api';
}

export const API_BASE = resolveBase();
/** Origin of the API server (used for uploaded media URLs). */
export const API_ORIGIN = API_BASE.replace(/\/api$/, '');

export class ApiError extends Error {
  status: number;
  details?: unknown;
  constructor(message: string, status: number, details?: unknown) {
    super(message);
    this.status = status;
    this.details = details;
  }
  get isNetwork() {
    return this.status === 0;
  }
}

type Listener = () => void;
const unauthorizedListeners = new Set<Listener>();
/** Session context subscribes so an expired token signs the user out everywhere. */
export function onUnauthorized(fn: Listener) {
  unauthorizedListeners.add(fn);
  return () => {
    unauthorizedListeners.delete(fn);
  };
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined | null>;
  auth?: boolean;
  timeoutMs?: number;
  form?: FormData;
}

function buildUrl(path: string, query?: RequestOptions['query']) {
  const url = `${API_BASE}${path.startsWith('/') ? path : `/${path}`}`;
  if (!query) return url;
  const qs = Object.entries(query)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join('&');
  return qs ? `${url}?${qs}` : url;
}

export async function request<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, query, auth = true, timeoutMs = 15000, form } = opts;
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (body !== undefined && !form) headers['Content-Type'] = 'application/json';
  if (auth) {
    const token = await getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetch(buildUrl(path, query), {
      method,
      headers,
      body: form ?? (body !== undefined ? JSON.stringify(body) : undefined),
      signal: controller.signal,
    });
  } catch (e: any) {
    const aborted = e?.name === 'AbortError';
    throw new ApiError(
      aborted
        ? 'The server took too long to respond. Check your connection and try again.'
        : "Can't reach CODED FIT right now. Check your connection and try again.",
      0
    );
  } finally {
    clearTimeout(timer);
  }

  let data: any = null;
  const text = await res.text();
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!res.ok) {
    if (res.status === 401 && auth) unauthorizedListeners.forEach(fn => fn());
    const message = data?.message || `Request failed (${res.status}).`;
    throw new ApiError(message, res.status, data?.errors);
  }
  return data as T;
}

export const api = {
  get: <T>(path: string, query?: RequestOptions['query'], auth = true) => request<T>(path, { query, auth }),
  post: <T>(path: string, body?: unknown) => request<T>(path, { method: 'POST', body: body ?? {} }),
  put: <T>(path: string, body?: unknown) => request<T>(path, { method: 'PUT', body: body ?? {} }),
  patch: <T>(path: string, body?: unknown) => request<T>(path, { method: 'PATCH', body: body ?? {} }),
  del: <T>(path: string) => request<T>(path, { method: 'DELETE' }),
  upload: <T>(path: string, form: FormData) => request<T>(path, { method: 'POST', form, timeoutMs: 120000 }),
};

/** Turns relative upload paths ("/uploads/…") into absolute URLs. */
export function mediaUrl(src?: string | null): string | undefined {
  if (!src) return undefined;
  if (/^(https?:|data:|file:|blob:)/.test(src)) return src;
  return `${API_ORIGIN}${src.startsWith('/') ? '' : '/'}${src}`;
}

export function errorMessage(e: unknown, fallback = 'Something went wrong. Try again.'): string {
  if (e instanceof ApiError) return e.message;
  if (e instanceof Error && e.message) return e.message;
  return fallback;
}
