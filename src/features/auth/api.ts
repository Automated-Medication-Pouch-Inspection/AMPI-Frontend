import { ApiError, request } from '../../lib/api/client';
import { serverMode } from '../../lib/api/mode';
import * as mock from '../../mocks/mockAuth';
import { toSession } from './sessionResponse';
import { lastSignIn, shareSignIn } from './tabSync';
import type { Credentials, Session } from './types';

// 인증 API(S-01·S-01R·S-02). 화면·세션 저장소는 이 함수들만 쓴다.
// 서버 모드(lib/api/mode.ts)는 실제 서버를, 기본값은 개발용 가상 인증 서버(mocks/mockAuth.ts)를 부른다.
//
// - 세션은 서버가 httpOnly 쿠키로 유지한다. 프런트는 비밀번호·토큰을 브라우저 저장소에 두지 않는다.
// - 쿠키로 보내는 쓰기 요청은 서버가 Origin을 검사한다. 허용하지 않은 웹 주소면 403 untrusted_origin.
// - 서버의 로그인 실패는 계정이 없거나 비활성화됐어도 같은 401이다. 시도 제한(429)은 아직 서버에 없다.
// - 비밀번호 재설정 API는 아직 서버에 없다. 서버 모드에서는 화면을 "준비 중"으로 둔다(app/App.tsx).

const LOGOUT_TIMEOUT_MS = 10_000;

/** 진행 중인 로그아웃. 끝나기 전에 다시 로그인하면 늦게 온 로그아웃 응답이 새 로그인 쿠키를 지울 수 있어 먼저 기다린다. */
let pendingLogout: Promise<void> = Promise.resolve();
/** 진행 중인 로그인. 겹쳐 보내면 늦게 끝난 앞사람의 로그인이 쿠키를 차지하므로, 끝난 뒤에 다음 로그인을 보낸다. */
let pendingLogin: Promise<unknown> = Promise.resolve();
/** 마지막으로 로그아웃을 요청할 때의 로그인 */
let signInAtLogout: string | null = null;

/**
 * GET /auth/session. 로그인하지 않았으면 null(401을 null로 바꾼다).
 * 답을 기다리는 사이 이 탭이나 다른 탭에서 새로 로그인했으면 앞 로그인에 대한 답이므로 버리고 다시 묻는다.
 */
export async function fetchSession(): Promise<Session | null> {
  if (!serverMode) return mock.getSession();
  const signIn = lastSignIn();
  const answer = await request('/auth/session', { asksSession: true }).then(body => ({ session: toSession(body) })).catch((error: unknown) => ({ error }));
  if (lastSignIn() !== signIn) return fetchSession();
  if ('session' in answer) return answer.session;
  if (answer.error instanceof ApiError && answer.error.kind === 'unauthorized') return null;
  throw answer.error;
}

/** POST /auth/session. 소속 약국이 한 곳이면 서버가 그 약국을 선택한 세션을 돌려준다. */
export function login(credentials: Credentials): Promise<Session> {
  if (!serverMode) return mock.login(credentials);
  const next = pendingLogin.catch(() => undefined).then(() => startSession(credentials));
  pendingLogin = next;
  return next;
}

async function startSession(credentials: Credentials): Promise<Session> {
  await pendingLogout.catch(() => undefined);
  const session = toSession(await request('/auth/session', { method: 'POST', body: JSON.stringify(credentials) }));
  shareSignIn();
  return session;
}

/**
 * POST /auth/logout. 실패하면 서버 쿠키가 남아 새로고침했을 때 다시 로그인된 상태로 열린다. 화면이 알려야 한다.
 * 이미 끝난 세션(401)은 로그아웃된 것으로 본다. keepalive: 누른 직후 탭을 닫거나 새로고침해도 요청을 끝까지 보낸다.
 */
export function logout(): Promise<void> {
  if (!serverMode) return mock.logout();
  signInAtLogout = lastSignIn();
  pendingLogout = request('/auth/logout', { method: 'POST', keepalive: true, timeoutMs: LOGOUT_TIMEOUT_MS })
    .then(() => undefined, (error: unknown) => {
      if (error instanceof ApiError && error.kind === 'unauthorized') return;
      throw error;
    });
  return pendingLogout;
}

/**
 * 로그아웃을 요청한 뒤 다른 탭에서 새로 로그인했는지. 서버는 새로 로그인할 때 앞의 로그인을 끝내므로 로그아웃을 다시 보낼 필요가 없다.
 * 다시 보내면 쿠키에 있는 새 로그인이 끝난다.
 */
export function signedInSinceLogout() { return lastSignIn() !== signInAtLogout; }

/** PUT /auth/session/pharmacy. 소속이 아닌 약국이면 403. 가상 서버의 요청은 끊을 수 없으므로, 부르는 쪽이 답을 쓰기 전에 signal을 본다. */
export async function selectPharmacy(pharmacyId: string, signal: AbortSignal): Promise<Session> {
  if (!serverMode) return mock.selectPharmacy(pharmacyId);
  return toSession(await request('/auth/session/pharmacy', { method: 'PUT', body: JSON.stringify({ pharmacyId }), signal }));
}

/** POST /auth/password-reset { email } */
export function requestPasswordReset(email: string): Promise<void> {
  return mock.requestPasswordReset(email);
}

/** GET /auth/password-reset/:token. 화면을 열 때 링크가 살아 있는지 확인한다. */
export function checkResetToken(token: string): Promise<void> {
  return mock.checkResetToken(token);
}

/** POST /auth/password-reset/:token { password }. 성공하면 기존 세션은 끝난다. */
export function resetPassword(token: string, password: string): Promise<void> {
  return mock.resetPassword(token, password);
}
