import type { ApiErrorKind } from '../../lib/api/client';
import type { Session, SessionRole, SignOutReason } from './types';

// 인증 화면의 입력 검증과 문구(순수 함수).

/** 임시값(회의 안건): 자동 로그아웃 15분, 끝나기 60초 전 경고. 조제실 공용 PC 기준. */
export const IDLE_TIMEOUT_MS = 15 * 60 * 1000;
export const IDLE_WARNING_MS = 60 * 1000;
/** 임시값: 로그인한 뒤 뒤로 가기로 로그인 화면에 나왔을 때 로그인을 남겨 두는 시간. 실수로 눌렀으면 이 안에 돌아간다(WCAG 2.2.1은 20초 이상). */
export const LEAVE_GRACE_MS = 30 * 1000;

/** 임시값(회의 안건): 8자 이상, 영문·숫자 포함. 최종 규칙은 서버가 검사한다(422). */
export const PASSWORD_RULE_TEXT = '8자 이상, 영문과 숫자를 함께 넣으세요.';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type AuthField = 'email' | 'password' | 'passwordConfirm';
export interface AuthFieldError { field: AuthField; message: string }

export function validateEmail(email: string): AuthFieldError | null {
  const value = email.trim();
  if (!value) return { field: 'email', message: '이메일을 입력하세요.' };
  if (!EMAIL_PATTERN.test(value)) return { field: 'email', message: '이메일 형식을 확인하세요. 예: name@pharmacy.kr' };
  return null;
}

export function validateLogin(email: string, password: string): AuthFieldError[] {
  const errors: AuthFieldError[] = [];
  const emailError = validateEmail(email);
  if (emailError) errors.push(emailError);
  if (!password) errors.push({ field: 'password', message: '비밀번호를 입력하세요.' });
  return errors;
}

export function validateNewPassword(password: string, confirm: string): AuthFieldError[] {
  if (!password) return [{ field: 'password', message: '새 비밀번호를 입력하세요.' }];
  if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    return [{ field: 'password', message: `비밀번호 규칙에 맞지 않습니다. ${PASSWORD_RULE_TEXT}` }];
  }
  if (password !== confirm) return [{ field: 'passwordConfirm', message: '비밀번호가 서로 다릅니다. 같은 비밀번호를 다시 입력하세요.' }];
  return [];
}

export function loginErrorMessage(kind: ApiErrorKind) {
  switch (kind) {
    // 계정이 없을 때와 비밀번호가 틀릴 때 같은 문구(계정 존재 여부를 드러내지 않는다).
    case 'unauthorized': return '이메일 또는 비밀번호가 올바르지 않습니다. 다시 입력하세요.';
    // 모든 소속이 비활성화된 계정(4-3단계 임시값, 회의 안건 30). 비밀번호가 맞을 때만 서버가 403을 준다.
    case 'forbidden': return '비활성화된 계정입니다. 약국의 관리약사에게 문의하세요.';
    case 'untrusted-origin': return '허용되지 않은 웹 주소에서 접속해 로그인할 수 없습니다. 계정 문제가 아닙니다. 서비스 담당자에게 지금 접속한 주소를 알려 주세요.';
    case 'validation': return '서버가 이메일이나 비밀번호의 형식을 받아들이지 않았습니다. 입력한 내용을 확인하세요.';
    case 'rate-limited': return '로그인 시도가 너무 많습니다. 잠시 후 다시 시도하거나 비밀번호를 재설정하세요.';
    case 'network': return '네트워크 연결이 끊겨 로그인하지 못했습니다. 연결을 확인한 뒤 다시 시도하세요.';
    default: return '서버 오류로 로그인하지 못했습니다. 잠시 후 다시 시도하세요.';
  }
}

export function pharmacyErrorMessage(kind: ApiErrorKind) {
  switch (kind) {
    case 'forbidden': return '이 약국에 접근할 권한이 없습니다. 소속이 바뀌었을 수 있으니 관리약사에게 확인하세요.';
    case 'untrusted-origin': return '허용되지 않은 웹 주소에서 접속해 약국을 선택할 수 없습니다. 서비스 담당자에게 지금 접속한 주소를 알려 주세요.';
    case 'network': return '네트워크 연결이 끊겨 약국을 선택하지 못했습니다. 연결을 확인한 뒤 다시 시도하세요.';
    default: return '서버 오류로 약국을 선택하지 못했습니다. 잠시 후 다시 시도하세요.';
  }
}

export function signOutMessage(reason: SignOutReason) {
  switch (reason) {
    case 'logged-out': return '로그아웃했습니다.';
    case 'idle': return '오랫동안 사용하지 않아 자동으로 로그아웃했습니다. 다시 로그인하면 보던 화면으로 돌아갑니다.';
    case 'expired': return '로그인이 만료됐습니다. 다시 로그인하면 보던 화면으로 돌아갑니다.';
    case 'password-changed': return '비밀번호를 바꿨습니다. 새 비밀번호로 로그인하세요.';
    case 'invite-accepted': return '계정을 만들었습니다. 새 비밀번호로 로그인하세요.';
  }
}

const AUTH_PATHS = ['/login', '/password-reset', '/select-pharmacy', '/invite'];

/**
 * 로그인 후 돌아갈 주소. 앱 안의 경로만 허용한다(다른 사이트로 보내는 열린 리디렉션 방지).
 * 인증 화면 자체나 이상한 값이면 실시간 검수(/live).
 */
export function safeReturnPath(from: unknown): string {
  if (typeof from !== 'string' || !from.startsWith('/') || from.startsWith('//') || from.includes('\\')) return '/live';
  const pathname = from.split(/[?#]/)[0];
  if (AUTH_PATHS.some(path => pathname === path || pathname.startsWith(`${path}/`))) return '/live';
  return from;
}

export const OPERATOR_HOME = '/admin';

/** 운영자 콘솔(S-13) 주소인지. */
function isOperatorPath(path: string) {
  const pathname = path.split(/[?#]/)[0];
  return pathname === OPERATOR_HOME || pathname.startsWith(`${OPERATOR_HOME}/`);
}

/** 로그인한 뒤 보낼 주소. 운영자는 약국 화면을 쓰지 않으므로 콘솔 안의 주소로만 돌아간다. */
export function landingPath(session: Session, from: unknown): string {
  const path = safeReturnPath(from);
  return session.user.role === 'operator' && !isOperatorPath(path) ? OPERATOR_HOME : path;
}

/** 상단의 AMPI를 누르면 갈 처음 화면. 로그인하기 전에는 로그인, 약국을 고르기 전에는 약국 선택이다. */
export function homePath(session: Session | null): string {
  if (!session) return '/login';
  if (session.user.role !== 'operator' && !session.pharmacy) return '/select-pharmacy';
  return landingPath(session, null);
}

const roleLabels: Record<SessionRole, string> = { manager: '관리약사', pharmacist: '약사', operator: '운영자' };
export function roleLabel(role: SessionRole) { return roleLabels[role]; }
