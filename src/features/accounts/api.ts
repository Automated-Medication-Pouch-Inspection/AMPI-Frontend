import { ApiError, checkAuthError } from '../../lib/api/client';
import * as mock from '../../mocks/mockAccounts';
import type { UserRole } from '../auth/types';
import type { AcceptInviteInput, Account, AccountConflictReason, Invitation, InviteInput } from './types';

// 계정 관리 API 연동 지점(S-09, V1-105~108). 지금은 개발용 가상 서버(mocks/mockAccounts.ts)를 부른다.
// 서버 연동 시 이 파일만 request()로 바꾼다. 화면은 이 함수들만 쓴다.
//
// 계약 가정(서버팀 확인 필요, 회의 안건 26~31):
// - 모든 요청은 로그인 세션의 "선택한 약국" 기준이다. 약국 ID를 주소에 넣지 않는다(서버가 세션으로 정한다).
// - 권한: 선택한 약국의 관리약사만 쓸 수 있다. 아니면 403. 화면 숨김(메뉴)은 편의일 뿐이다.
// - 바꾸는 요청은 바뀐 뒤의 목록 전체를 돌려준다(약국 계정 수가 적다고 가정, 페이지 없음).
// - 규칙 위반은 409 + { reason }: exists(이미 있는 이메일), already-invited, last-manager(마지막 관리약사), self(본인 비활성화).
// - 401이면 인증 기능에 알려 다시 로그인하게 한다(checkAuthError).

/** GET /accounts */
export function fetchAccounts(): Promise<Account[]> {
  return mock.listAccounts().catch(checkAuthError);
}

/** POST /invitations { email, role }. 초대 메일을 보낸다. */
export function inviteAccount(input: InviteInput): Promise<Account[]> {
  return mock.inviteAccount(input).catch(checkAuthError);
}

/** POST /invitations/:id/resend. 새 링크를 보내고 이전 링크는 무효가 된다. */
export function resendInvite(inviteId: string): Promise<Account[]> {
  return mock.resendInvite(inviteId).catch(checkAuthError);
}

/** DELETE /invitations/:id */
export function cancelInvite(inviteId: string): Promise<Account[]> {
  return mock.cancelInvite(inviteId).catch(checkAuthError);
}

/** PATCH /accounts/:id { role } (V1-107) */
export function changeRole(accountId: string, role: UserRole): Promise<Account[]> {
  return mock.changeRole(accountId, role).catch(checkAuthError);
}

/** POST /accounts/:id/deactivate (V1-108). 삭제하지 않는다. 판정 기록은 남는다. */
export function deactivateAccount(accountId: string): Promise<Account[]> {
  return mock.deactivateAccount(accountId).catch(checkAuthError);
}

/** POST /accounts/:id/activate */
export function reactivateAccount(accountId: string): Promise<Account[]> {
  return mock.reactivateAccount(accountId).catch(checkAuthError);
}

/** GET /invitations/:token (로그인 없이). 만료·취소·사용된 링크는 404. */
export function checkInvite(token: string): Promise<Invitation> {
  return mock.checkInvite(token);
}

/** POST /invitations/:token/accept { name, password }. 성공하면 계정이 활성화된다. 이름 1~30자, 비밀번호 규칙은 서버가 다시 검사한다(422). */
export function acceptInvite(token: string, input: AcceptInviteInput): Promise<void> {
  return mock.acceptInvite(token, input);
}

/** 409 응답의 이유. 형식이 다르면 null. */
export function conflictReason(error: unknown): AccountConflictReason | null {
  if (!(error instanceof ApiError) || error.kind !== 'conflict') return null;
  const reason = (error.detail as { reason?: unknown } | undefined)?.reason;
  return reason === 'exists' || reason === 'already-invited' || reason === 'last-manager' || reason === 'self' ? reason : null;
}
