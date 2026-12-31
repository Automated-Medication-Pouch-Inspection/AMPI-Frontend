// 서버 모드(lib/api/mode.ts)에서 쓰는 공통 요청. 가상 데이터 모드는 네트워크를 쓰지 않고 오류 형식만 함께 쓴다.
// 주소는 항상 자기 주소의 상대 경로다. 백엔드로 넘기는 일은 개발 서버 프록시(vite.config.ts)와 배포 환경이 한다.
const baseUrl = (import.meta.env.VITE_API_BASE_URL || '/api/v1').replace(/\/$/, '');

/**
 * 화면이 원인별 문구를 고를 수 있도록 오류를 구분한다(계획 §4-3 저장 실패).
 * - untrusted-origin: 서버가 허용하지 않은 웹 주소에서 요청했다. 같은 403이지만 계정이나 권한 문제가 아니다.
 * - pharmacy-changed: 이 로그인에서 고른 약국이 요청한 약국과 다르다. 다른 탭에서 바꿨거나 이 탭에서 바꾸다가 화면을 떠난 경우이고 권한 문제가 아니다.
 * - invalid-response: 서버가 성공이라고 답했지만 내용이 약속한 형식과 다르다(lib/api/parse.ts).
 */
export type ApiErrorKind = 'network' | 'unauthorized' | 'forbidden' | 'untrusted-origin' | 'pharmacy-changed' | 'not-found' | 'conflict' | 'validation' | 'rate-limited' | 'server' | 'invalid-response';

/** 서버가 답하지 않을 때 기다리는 최대 시간. 지나면 network 오류로 끝나 화면이 다시 시도하게 한다. */
const REQUEST_TIMEOUT_MS = 30_000;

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

  /** 서버의 오류 이름(예: pouch_not_reviewable). 같은 상태 코드의 이유를 나눌 때만 쓴다. */
  get code() { return errorCode(this.detail); }
}

/** 서버의 오류 이름. FastAPI는 오류 본문을 { "detail": "..." }로 준다. 422의 detail은 목록이라 이름이 없다. */
function errorCode(body: unknown) {
  const detail = (body as { detail?: unknown } | null | undefined)?.detail;
  return typeof detail === 'string' ? detail : null;
}

function kindFrom(status: number, code: string | null): ApiErrorKind {
  if (status === 401) return 'unauthorized';
  if (status === 403 && code === 'untrusted_origin') return 'untrusted-origin';
  if (status === 403 && code === 'pharmacy_not_selected') return 'pharmacy-changed';
  if (status === 403) return 'forbidden';
  // 소속이 해제된 약국은 404로 온다. 찾는 약포지가 없는 것과 다르다.
  if (status === 404 && code === 'pharmacy_not_found') return 'forbidden';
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

interface RequestOptions extends RequestInit {
  /** 이 시간 안에 답이 끝나지 않으면 network 오류로 끝낸다. */
  timeoutMs?: number;
  /** 401이 "로그인하지 않음"이라는 답인 요청. 지금 로그인의 만료로 알리지 않고, 뜻은 부르는 쪽이 정한다. */
  asksSession?: boolean;
}

/**
 * 응답 본문의 형식은 여기서 확인하지 않는다. unknown으로 받아 기능별 api.ts가 확인한다.
 * 부르는 쪽의 취소와 제한 시간을 AbortController로 합친다. AbortSignal.any·timeout은 없는 브라우저가 있다(Safari 17.4·Chrome 116 미만).
 */
export async function request(path: string, { timeoutMs = REQUEST_TIMEOUT_MS, asksSession = false, ...options }: RequestOptions = {}): Promise<unknown> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  const timer = setTimeout(abort, timeoutMs);
  if (options.signal?.aborted) abort();
  options.signal?.addEventListener('abort', abort);
  try {
    return await send(path, options, controller.signal, asksSession);
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', abort);
  }
}

/** signal: 부르는 쪽의 취소와 제한 시간을 합친 것. options.signal은 부르는 쪽이 그만뒀는지 볼 때만 쓴다. */
async function send(path: string, options: RequestInit, signal: AbortSignal, asksSession: boolean): Promise<unknown> {
  const headers = new Headers(options.headers);
  headers.set('Accept', 'application/json');
  if (options.body !== undefined && options.body !== null) headers.set('Content-Type', 'application/json');
  let response: Response;
  try {
    response = await fetch(`${baseUrl}/${path.replace(/^\//, '')}`, { ...options, headers, signal });
  } catch {
    throw new ApiError('network', null);
  }
  const requestId = response.headers.get('x-request-id') ?? undefined;
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => undefined);
    // 이미 그만둔 요청(약국 변경·로그아웃)의 401이 새 로그인을 만료시키지 않게 한다.
    if (options.signal?.aborted) throw new ApiError('network', null);
    const error = new ApiError(kindFrom(response.status, errorCode(body)), response.status, requestId, body);
    if (asksSession) throw error;
    checkAuthError(error);
  }
  // 204(로그아웃)는 본문이 없다.
  if (response.status === 204) return undefined;
  // 주소 연결이 빠지면 API 대신 화면 HTML이 200으로 온다. 성공으로 다루지 않는다.
  return await response.json().catch(() => {
    // 본문을 받는 도중 끊기거나 시간이 지난 것은 형식 문제가 아니다.
    throw new ApiError(signal.aborted ? 'network' : 'invalid-response', signal.aborted ? null : response.status, requestId);
  });
}
