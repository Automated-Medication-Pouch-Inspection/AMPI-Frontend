// 실제 서버를 연결할 때 사용합니다. 1단계 시연 데이터는 네트워크를 사용하지 않습니다.
const baseUrl = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '');

/** 화면이 원인별 문구를 고를 수 있도록 오류를 구분한다(계획 §4-3 저장 실패). */
export type ApiErrorKind = 'network' | 'unauthorized' | 'forbidden' | 'not-found' | 'conflict' | 'validation' | 'rate-limited' | 'server';

export class ApiError extends Error {
  readonly kind: ApiErrorKind;
  readonly status: number | null;
  readonly requestId?: string;
  /** 오류 응답 본문(예: 409의 현재 판정). 형식은 기능별 api.ts가 확인한다. */
  readonly detail?: unknown;

  constructor(kind: ApiErrorKind, status: number | null, requestId?: string, detail?: unknown) {
    super(`api-error:${kind}`);
    this.name = 'ApiError';
    this.kind = kind;
    this.status = status;
    this.requestId = requestId;
    this.detail = detail;
  }
}

function kindFromStatus(status: number): ApiErrorKind {
  if (status === 401) return 'unauthorized';
  if (status === 403) return 'forbidden';
  if (status === 404) return 'not-found';
  if (status === 409) return 'conflict';
  if (status === 422) return 'validation';
  if (status === 429) return 'rate-limited';
  return 'server';
}

/**
 * 401(로그인 만료)을 받으면 알릴 곳. 인증 기능(features/auth)이 등록한다.
 * 기능별 api.ts가 가상 서버를 부를 때도 checkAuthError로 같은 경로를 탄다.
 */
let unauthorizedHandler: (() => void) | null = null;

export function setUnauthorizedHandler(handler: (() => void) | null) {
  unauthorizedHandler = handler;
}

/** 오류가 401이면 인증 기능에 알린 뒤 그대로 다시 던진다. 화면은 원래 오류 문구도 함께 보여 줄 수 있다. */
export function checkAuthError(error: unknown): never {
  if (error instanceof ApiError && error.kind === 'unauthorized') unauthorizedHandler?.();
  throw error;
}

export async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${baseUrl}/${path.replace(/^\//, '')}`, { ...options, headers: { Accept: 'application/json', ...options.headers } });
  } catch {
    throw new ApiError('network', null);
  }
  if (!response.ok) {
    const detail: unknown = await response.json().catch(() => undefined);
    checkAuthError(new ApiError(kindFromStatus(response.status), response.status, response.headers.get('x-request-id') ?? undefined, detail));
  }
  return response.json() as Promise<T>;
}
