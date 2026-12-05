import axios, { isAxiosError, type AxiosError, type AxiosRequestConfig } from 'axios';
import { API_BASE } from '$lib/config';
import type { ApiFailure, ApiSuccess } from '$lib/types/common';
import { cleanParams, type QueryValue } from '$lib/utils/filters';
import { getAccessToken, refreshSession } from './session';

declare module 'axios' {
  interface AxiosRequestConfig {
    /** Skip the refresh and retry on a 401 (login and logout calls). */
    skipAuthRefresh?: boolean;
    _retried?: boolean;
  }
}

/** Every failed call becomes this: a `code` to branch on and a message that is safe to show. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
  get isUnauthorized() {
    return this.status === 401;
  }
  get isForbidden() {
    return this.status === 403;
  }
  get isNotFound() {
    return this.status === 404;
  }
  get isValidation() {
    return this.status === 400;
  }
}

export function toApiError(err: unknown): ApiError {
  if (err instanceof ApiError) return err;
  if (isAxiosError(err)) {
    const body = err.response?.data as Partial<ApiFailure> | undefined;
    if (body?.error?.message) {
      return new ApiError(
        body.error.message,
        err.response!.status,
        body.error.code ?? 'ERROR',
        body.error.details,
      );
    }
    if (err.code === 'ECONNABORTED')
      return new ApiError('The server took too long to respond.', 0, 'TIMEOUT');
    if (!err.response)
      return new ApiError(
        'Cannot reach the server. Check your connection and try again.',
        0,
        'NETWORK_ERROR',
      );
    return new ApiError('Unexpected server response.', err.response.status, 'UNEXPECTED_RESPONSE');
  }
  return new ApiError('Something went wrong.', 0, 'UNKNOWN');
}

export const http = axios.create({
  baseURL: API_BASE,
  withCredentials: true,
  timeout: 15_000,
  headers: { Accept: 'application/json' },
});

http.interceptors.request.use((config) => {
  const token = getAccessToken();
  if (token) config.headers.set('Authorization', `Bearer ${token}`);
  return config;
});

http.interceptors.response.use(
  (res) => res,
  async (err: AxiosError) => {
    const cfg = err.config;
    if (err.response?.status === 401 && cfg && !cfg.skipAuthRefresh && !cfg._retried) {
      cfg._retried = true;
      try {
        if (await refreshSession()) return http(cfg); // the request interceptor adds the new token
      } catch {
        // refresh failed (offline or 5xx), so report the original error below
      }
    }
    throw toApiError(err);
  },
);

type Params = Record<string, QueryValue>;
const unwrap = <T>(p: Promise<{ data: ApiSuccess<T> }>) => p.then((r) => r.data.data);

export const api = {
  get: <T>(url: string, params?: Params, config?: AxiosRequestConfig) =>
    unwrap<T>(http.get<ApiSuccess<T>>(url, { ...config, params: params ? cleanParams(params) : undefined })),
  post: <T>(url: string, body?: unknown, config?: AxiosRequestConfig) =>
    unwrap<T>(http.post<ApiSuccess<T>>(url, body, config)),
  patch: <T>(url: string, body?: unknown, config?: AxiosRequestConfig) =>
    unwrap<T>(http.patch<ApiSuccess<T>>(url, body, config)),
  delete: <T>(url: string, config?: AxiosRequestConfig) => unwrap<T>(http.delete<ApiSuccess<T>>(url, config)),
};
