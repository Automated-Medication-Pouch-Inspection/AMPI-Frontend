import type { StatusTone } from '../../components/ui/StatusTag';
import type { ApiErrorKind } from '../../lib/api/client';
import { validateEmail } from '../auth/authRules';
import type { Account, AccountConflictReason, InviteInput } from './types';

// 계정 관리 화면의 표시·검증·문구(순수 함수).

/** 초대 링크가 지났는지. 서버가 준 만료 시각 기준. 화면을 연 채 만료 시각이 지나도 다시 불러오기 전까지는 갱신하지 않는다(링크 유효성은 서버가 판단). */
export function inviteExpired(account: Account, now = Date.now()) {
  return account.status === 'invited' && Boolean(account.inviteExpiresAt) && Date.parse(account.inviteExpiresAt ?? '') <= now;
}

export function statusView(account: Account, now = Date.now()): { label: string; tone: StatusTone } {
  if (account.status === 'active') return { label: '활성', tone: 'ok' };
  if (account.status === 'inactive') return { label: '비활성', tone: 'neutral' };
  return inviteExpired(account, now) ? { label: '초대 만료', tone: 'warn' } : { label: '대기', tone: 'info' };
}

/** 화면에 부를 이름. 초대 대기는 이름이 없으므로 이메일. */
export function displayName(account: Account) {
  return account.name ?? account.email;
}

export function validateInvite(input: InviteInput) {
  return validateEmail(input.email);
}

/** 임시값: 이름 1~30자. */
export const NAME_MAX = 30;
export function validateName(name: string): string | null {
  const value = name.trim();
  if (!value) return '이름을 입력하세요.';
  if (value.length > NAME_MAX) return `이름은 ${NAME_MAX}자 이하로 입력하세요.`;
  return null;
}

export function conflictMessage(reason: AccountConflictReason) {
  switch (reason) {
    case 'exists': return '이미 등록된 이메일입니다. 다른 이메일을 입력하세요.';
    case 'already-invited': return '이미 초대한 이메일입니다. 목록에서 초대를 다시 보내세요.';
    case 'last-manager': return '약국에는 관리약사가 한 명 이상 있어야 합니다. 다른 계정을 먼저 관리약사로 바꾸세요.';
    case 'self': return '본인 계정은 비활성화할 수 없습니다. 다른 관리약사에게 요청하세요.';
  }
}

/** 요청 실패 문구. action: "초대하지", "바꾸지" 등. */
export function failureMessage(kind: ApiErrorKind, action: string) {
  switch (kind) {
    case 'forbidden': return `권한이 없어 ${action} 못했습니다. 관리약사만 계정을 관리할 수 있습니다.`;
    case 'not-found': return `계정을 찾지 못해 ${action} 못했습니다. 목록을 새로 불러왔습니다.`;
    case 'network': return `네트워크 연결이 끊겨 ${action} 못했습니다. 연결을 확인한 뒤 다시 시도하세요.`;
    case 'unauthorized': return `로그인이 만료돼 ${action} 못했습니다.`;
    default: return `서버 오류로 ${action} 못했습니다. 잠시 후 다시 시도하세요.`;
  }
}

const dateFormat = new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Seoul' });
export function formatExpiry(iso: string) {
  return dateFormat.format(new Date(iso));
}
