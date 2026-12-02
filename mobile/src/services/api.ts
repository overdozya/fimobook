import Constants from 'expo-constants';
import { Platform } from 'react-native';

function trimTrailingSlash(value: string) {
  return value.replace(/\/+$/, '');
}

function inferDevelopmentApiUrl() {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    return window.location.origin;
  }
  const expoHost = Constants.expoConfig?.hostUri?.split(':')[0];
  if (expoHost) return `http://${expoHost}:8080`;
  if (Platform.OS === 'android') return 'http://10.0.2.2:8080';
  return 'http://localhost:8080';
}

export const apiBaseUrl = trimTrailingSlash(
  process.env.EXPO_PUBLIC_API_URL?.trim() || inferDevelopmentApiUrl(),
);

export function resolveApiResourceUrl(url: string | null | undefined) {
  if (!url) return undefined;
  return url.startsWith('/') ? `${apiBaseUrl}${url}` : url;
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code = 'REQUEST_FAILED',
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

const PUBLIC_ERROR_CODE = /^[A-Z][A-Z0-9_]{2,63}$/;

function defaultErrorMessage(status: number) {
  if (status === 400) return '입력 내용을 확인해주세요.';
  if (status === 401) return '로그인이 만료되었습니다. 다시 로그인해주세요.';
  if (status === 403) return '이 요청을 처리할 권한이 없습니다.';
  if (status === 404) return '요청한 정보를 찾을 수 없습니다.';
  if (status === 405) return '지원하지 않는 요청 방식입니다.';
  if (status === 406) return '지원하지 않는 응답 형식입니다.';
  if (status === 409) return '현재 상태에서는 요청을 처리할 수 없습니다.';
  if (status === 413) return '입력한 내용이 너무 큽니다.';
  if (status === 415) return '지원하지 않는 입력 형식입니다.';
  if (status === 422) return '입력 내용을 다시 확인해주세요.';
  if (status === 429) return '요청이 너무 많습니다. 잠시 후 다시 시도해주세요.';
  if (status === 503) return '서비스가 일시적으로 원활하지 않습니다. 잠시 후 다시 시도해주세요.';
  if (status >= 500) return '서비스가 일시적으로 원활하지 않습니다. 잠시 후 다시 시도해주세요.';
  return '요청을 처리하지 못했습니다. 다시 시도해주세요.';
}

export function toUserMessage(error: unknown, fallback = '요청을 처리하지 못했습니다.') {
  return error instanceof ApiError ? error.message : fallback;
}

interface RequestOptions {
  body?: unknown;
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  signal?: AbortSignal;
  token?: string | null;
  timeoutMs?: number;
}

function isAbortSignal(value: RequestOptions | AbortSignal): value is AbortSignal {
  return 'aborted' in value && 'addEventListener' in value;
}

interface AuthenticatedSession {
  resolveToken(requested: string): string | null;
  generation(): number;
  refresh(requested: string, generation: number): Promise<string | null>;
  invalidate(requested: string, generation: number): Promise<void>;
}

let authenticatedSession: AuthenticatedSession | null = null;
export function registerAuthenticatedSession(session: AuthenticatedSession) {
  authenticatedSession = session;
  return () => { if (authenticatedSession === session) authenticatedSession = null; };
}

export async function requestJson<T>(path: string, options: RequestOptions | AbortSignal = {}): Promise<T> {
  const normalized = isAbortSignal(options) ? { signal: options } : options;
  const handler = authenticatedSession;
  const generation = handler?.generation();
  const requested = normalized.token;
  let token = requested;
  if (requested && handler) {
    token = handler.resolveToken(requested);
    if (!token) throw new ApiError('로그인이 만료되었습니다. 다시 로그인해주세요.', 401, 'AUTHENTICATION_REQUIRED');
  }
  try {
    return await performRequest<T>(path, { ...normalized, token });
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401 || !token || !handler || normalized.signal?.aborted) throw error;
    const renewed = await handler.refresh(token, generation!);
    if (!renewed) throw error;
    try {
      return await performRequest<T>(path, { ...normalized, token: renewed });
    } catch (retryError) {
      if (retryError instanceof ApiError && retryError.status === 401) {
        await handler.invalidate(renewed, generation!).catch(() => undefined);
      }
      throw retryError;
    }
  }
}

async function performRequest<T>(path: string, options: RequestOptions): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  const controller = new AbortController();
  let timedOut = false;
  const forwardAbort = () => controller.abort(options.signal?.reason);
  if (options.signal?.aborted) forwardAbort();
  else options.signal?.addEventListener('abort', forwardAbort, { once: true });
  const timeout = setTimeout(() => { timedOut = true; controller.abort(); }, options.timeoutMs ?? 15_000);
  try {
    const response = await fetch(`${apiBaseUrl}${path}`, {
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      cache: 'no-store', headers, method: options.method ?? 'GET', signal: controller.signal,
    });
    if (!response.ok) {
      let message = defaultErrorMessage(response.status);
      let code = 'REQUEST_FAILED';
      let retryAfterSeconds: number | undefined;
      try {
        const body = (await response.json()) as { code?: unknown; message?: unknown; retryAfterSeconds?: unknown };
        if (typeof body.code === 'string' && PUBLIC_ERROR_CODE.test(body.code)) {
          code = body.code;
          if (typeof body.message === 'string' && body.message.trim().length > 0 && body.message.length <= 160) message = body.message.trim();
        }
        if (typeof body.retryAfterSeconds === 'number' && Number.isFinite(body.retryAfterSeconds) && body.retryAfterSeconds > 0) {
          retryAfterSeconds = Math.min(86400, Math.ceil(body.retryAfterSeconds));
        }
      } catch { /* A proxy may return a non-JSON error. */ }
      if (!retryAfterSeconds) {
        const value = Number(response.headers.get('Retry-After'));
        if (Number.isFinite(value) && value > 0) retryAfterSeconds = Math.min(86400, Math.ceil(value));
      }
      throw new ApiError(message, response.status, code, retryAfterSeconds);
    }
    if (response.status === 204) return undefined as T;
    const text = await response.text();
    if (!text) return undefined as T;
    try { return JSON.parse(text) as T; }
    catch { throw new ApiError('서버 응답을 확인하지 못했습니다. 잠시 후 다시 시도해주세요.', 0, 'INVALID_RESPONSE'); }
  } catch (error) {
    if (options.signal?.aborted) throw error;
    if (timedOut) throw new ApiError('서버 응답이 늦습니다. 네트워크를 확인하고 다시 시도해주세요.', 0, 'REQUEST_TIMEOUT');
    if (error instanceof ApiError) throw error;
    throw new ApiError('네트워크 연결을 확인하고 다시 시도해주세요.', 0, 'NETWORK_ERROR');
  } finally {
    clearTimeout(timeout);
    options.signal?.removeEventListener('abort', forwardAbort);
  }
}
