import * as mock from '../../mocks/mockAuth';
import type { Credentials, Session } from './types';

// 인증 API 연동 지점(S-01·S-01R·S-02). 지금은 개발용 가상 인증 서버(mocks/mockAuth.ts)를 부른다.
// 서버 연동 시 이 파일만 request()로 바꾼다. 화면·세션 저장소는 이 함수들만 쓴다.
//
// 계약 가정(서버팀 확인 필요, 회의 안건 18~):
// - 세션은 서버가 httpOnly·Secure·SameSite 쿠키로 유지한다. 프런트는 비밀번호·토큰을 브라우저 저장소에 두지 않는다.
//   (쿠키 대신 토큰 방식이면 메모리 보관 + 갱신 요청을 이 파일에 추가한다.)
// - 쿠키 세션이면 CSRF 대책(헤더 토큰 등)이 필요하다. 형식은 서버팀이 정한다.
// - 로그인 실패는 계정 존재 여부와 관계없이 같은 401. 시도 제한은 서버가 하고 429로 알린다.
// - 재설정 요청은 계정이 없어도 성공(202)으로 답한다. 만료·사용된 링크는 404.

/** GET /auth/session. 로그인하지 않았으면 null(401을 null로 바꾼다). */
export function fetchSession(): Promise<Session | null> {
  return mock.getSession();
}

/** POST /auth/login. 소속 약국이 한 곳이면 서버가 그 약국을 선택한 세션을 돌려준다. */
export function login(credentials: Credentials): Promise<Session> {
  return mock.login(credentials);
}

/** POST /auth/logout. 실패해도 화면은 로그아웃 상태로 둔다(세션은 서버 만료로 끝난다). */
export function logout(): Promise<void> {
  return mock.logout();
}

/** PUT /auth/session/pharmacy. 소속이 아닌 약국이면 403. */
export function selectPharmacy(pharmacyId: string): Promise<Session> {
  return mock.selectPharmacy(pharmacyId);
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
