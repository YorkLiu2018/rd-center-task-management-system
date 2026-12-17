import { getRuntimeLocale, localizeError } from '../i18n';
import type { ErrorResponse } from './types';

const TOKEN_KEY = 'rdcenter.token';

function hasStorage(): boolean {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
}

export const tokenStore = {
  get(): string | null {
    return hasStorage() ? window.localStorage.getItem(TOKEN_KEY) : null;
  },
  set(token: string): void {
    if (hasStorage()) window.localStorage.setItem(TOKEN_KEY, token);
  },
  clear(): void {
    if (hasStorage()) window.localStorage.removeItem(TOKEN_KEY);
  },
};

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly errors?: Record<string, string[]>;

  constructor(status: number, code: string, message: string, errors?: Record<string, string[]>) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.errors = errors;
  }
}

export function getErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    return localizeError(getRuntimeLocale(), error.code, error.status, error.message);
  }
  if (error instanceof Error && error.message) return error.message;
  return getRuntimeLocale() === 'en' ? 'The action did not complete. Please try again.' : '操作没有成功，请稍后重试。';
}

type RequestOptions = Omit<RequestInit, 'body'> & { body?: unknown };

export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers = new Headers(options.headers);
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  if (options.body !== undefined && !isFormData) headers.set('Content-Type', 'application/json');
  const token = tokenStore.get();
  if (token) headers.set('Authorization', `Bearer ${token}`);

  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      ...options,
      headers,
      body:
        options.body === undefined
          ? undefined
          : isFormData
            ? (options.body as FormData)
            : JSON.stringify(options.body),
    });
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', '无法连接服务器，请检查网络或稍后重试。');
  }

  if (response.status === 401 && !path.startsWith('/auth/login')) {
    tokenStore.clear();
    window.dispatchEvent(new Event('rdcenter:unauthorized'));
  }

  if (response.status === 204) return undefined as T;

  const text = await response.text();
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const body = payload as Partial<ErrorResponse> | null;
    throw new ApiError(
      response.status,
      body?.code ?? 'HTTP_ERROR',
      body?.message ?? `请求没有成功（状态码 ${response.status}），请稍后重试。`,
      body?.errors,
    );
  }

  return payload as T;
}

/** 带鉴权下载文件（报表导出等），触发浏览器保存并返回服务端文件名。 */
export async function downloadFile(path: string, fallbackName: string): Promise<string> {
  const headers = new Headers();
  const token = tokenStore.get();
  if (token) headers.set('Authorization', `Bearer ${token}`);

  let response: Response;
  try {
    response = await fetch(`/api${path}`, { headers });
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', '无法连接服务器，请检查网络或稍后重试。');
  }

  if (response.status === 401) {
    tokenStore.clear();
    window.dispatchEvent(new Event('rdcenter:unauthorized'));
  }

  if (!response.ok) {
    let body: Partial<ErrorResponse> | null = null;
    try {
      body = (await response.json()) as Partial<ErrorResponse>;
    } catch {
      body = null;
    }
    throw new ApiError(
      response.status,
      body?.code ?? 'HTTP_ERROR',
      body?.message ?? `导出没有成功（状态码 ${response.status}），请稍后重试。`,
      body?.errors,
    );
  }

  const disposition = response.headers.get('Content-Disposition') ?? '';
  const utf8Match = /filename\*=UTF-8''([^;]+)/i.exec(disposition);
  const plainMatch = /filename="?([^";]+)"?/i.exec(disposition);
  const fileName = utf8Match ? decodeURIComponent(utf8Match[1]) : plainMatch ? plainMatch[1] : fallbackName;

  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 2000);
  return fileName;
}
