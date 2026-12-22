import { ApiError } from '../lib/api/client';
import type { Credentials, Pharmacy, Session, SessionUser, UserRole } from '../features/auth/types';

// 개발 전용 가상 인증 서버. 서버 연동 시 features/auth/api.ts가 이 파일 대신 실제 요청을 쓴다.
//
// 세션 유지: 실제 서버는 httpOnly 쿠키로 세션을 유지한다고 가정한다(브라우저 코드는 쿠키를 읽지 못한다).
// 가상 서버는 그 쿠키 대신 sessionStorage에 "사용자 ID·약국 ID"만 둔다. 비밀번호·토큰은 어디에도 저장하지 않는다.
// 탭을 닫으면 지워지고, 새로고침하면 남는다(쿠키 세션과 비슷하게).
// 아래 계정·비밀번호는 시연용 테스트 값이다. 실제 계정이 아니다.

const SESSION_KEY = 'medilux-mock-session';
export const DEMO_PASSWORD = 'medilux123';

/** 약국 소속. 역할·상태는 약국마다 따로 둔다(계정 관리 S-09는 선택한 약국 기준, 회의 안건 27). */
export interface MockMembership { role: UserRole; status: 'active' | 'inactive' }
export interface MockAccount { id: string; name: string; email: string; password: string; memberships: Record<string, MockMembership>; /** 운영자(S-13). 약국에 소속되지 않는다. */ operator?: boolean }

export const pharmacies: Pharmacy[] = [
  { id: 'ph-medi', name: '메디약국' },
  { id: 'ph-hana', name: '하나약국' },
];

const active = (role: UserRole): MockMembership => ({ role, status: 'active' });

export const accounts: MockAccount[] = [
  // 소속 약국이 두 곳 → 로그인 후 S-02 약국 선택. 두 약국의 관리약사.
  { id: 'u-kim', name: '김약사', email: 'kim@medilux.test', password: DEMO_PASSWORD, memberships: { 'ph-medi': active('manager'), 'ph-hana': active('manager') } },
  // 소속 약국이 한 곳 → 바로 들어간다
  { id: 'u-choi', name: '최약사', email: 'choi@medilux.test', password: DEMO_PASSWORD, memberships: { 'ph-medi': active('pharmacist') } },
  // 소속 약국이 없음(소속 해제) → S-02에서 안내
  { id: 'u-han', name: '한약사', email: 'han@medilux.test', password: DEMO_PASSWORD, memberships: {} },
  // 4-3단계 계정 관리 시연: 판정 기록에 이름이 남아 있는 약사들
  { id: 'u-park', name: '박약사', email: 'park@medilux.test', password: DEMO_PASSWORD, memberships: { 'ph-medi': active('pharmacist') } },
  // 비활성화된 계정 → 로그인하면 "비활성화된 계정" 안내(403)
  { id: 'u-lee', name: '이약사', email: 'lee@medilux.test', password: DEMO_PASSWORD, memberships: { 'ph-medi': { role: 'pharmacist', status: 'inactive' } } },
  // 운영자 → 약국 선택 없이 운영자 콘솔(S-13)로 간다
  { id: 'u-oper', name: '김운영', email: 'oper@medilux.test', password: DEMO_PASSWORD, memberships: {}, operator: true },
];

/** 활성 소속 약국 ID. 비활성 소속은 로그인·약국 선택에서 빠진다. */
export function activePharmacyIds(account: MockAccount) {
  return Object.entries(account.memberships).filter(([, membership]) => membership.status === 'active').map(([id]) => id);
}

/** 개발 패널 표시용. 계정 관리에서 바뀐 상태도 따라간다. */
export function demoAccounts() {
  return accounts.map(account => ({
    email: account.email,
    name: account.name,
    operator: Boolean(account.operator),
    pharmacyCount: activePharmacyIds(account).length,
    inactive: Object.keys(account.memberships).length > 0 && activePharmacyIds(account).length === 0,
  }));
}

interface StoredSession { userId: string; pharmacyId: string | null }

export interface AuthDevOptions {
  /** 응답 지연(ms) */
  delayMs: number;
  /** 약국 선택을 권한 없음(403)으로 거부한다(소속이 해제된 약국 재현). */
  forbidPharmacy: boolean;
  /** 계정 관리 요청을 서버 오류(500)로 실패시킨다. */
  failAccounts: boolean;
}

let authDev: AuthDevOptions = { delayMs: 400, forbidPharmacy: false, failAccounts: false };
const failedLogins = new Map<string, number>();
/** 비밀번호 재설정 토큰(메모리). 실제로는 서버가 메일로 보낸다. */
const resetTokens = new Map<string, { userId: string; expiresAt: number }>();
/** 가상 메일함: 개발 화면에서 재설정 링크를 열 수 있게 마지막 메일을 보여 준다. */
export interface MockMail { kind: 'reset' | 'invite'; to: string; link: string }
let lastMail: MockMail | null = null;
const listeners = new Set<() => void>();

const MAX_FAILED = 5;
const RESET_TTL_MS = 30 * 60 * 1000;

export function setLastMail(mail: MockMail | null) { lastMail = mail; refresh(); }
export function getLastMail() { return lastMail; }

function emit() { listeners.forEach(listener => listener()); }
export function subscribeMockAuth(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }

let snapshot: { dev: AuthDevOptions; lastMail: MockMail | null } = { dev: authDev, lastMail };
export function getMockAuthSnapshot() { return snapshot; }
export function refresh() { snapshot = { dev: authDev, lastMail }; emit(); }

export function setAuthDevOptions(patch: Partial<AuthDevOptions>) { authDev = { ...authDev, ...patch }; refresh(); }

export const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

export function readStored(): StoredSession | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredSession>;
    return typeof parsed.userId === 'string' ? { userId: parsed.userId, pharmacyId: parsed.pharmacyId ?? null } : null;
  } catch {
    return null;
  }
}

export function writeStored(next: StoredSession | null) {
  try {
    if (next) sessionStorage.setItem(SESSION_KEY, JSON.stringify(next));
    else sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // 저장소를 쓸 수 없는 환경(사생활 보호 모드 등)에서는 새로고침하면 로그아웃된다.
  }
}

/** 세션의 역할은 선택한 약국에서의 역할이다. 아직 고르지 않았으면 첫 활성 소속의 역할. */
function roleIn(account: MockAccount, pharmacyId: string | null): UserRole {
  const membership = (pharmacyId && account.memberships[pharmacyId]) || account.memberships[activePharmacyIds(account)[0]];
  return membership?.role ?? 'pharmacist';
}

function toSession(account: MockAccount, pharmacyId: string | null): Session {
  const ids = activePharmacyIds(account);
  const mine = pharmacies.filter(pharmacy => ids.includes(pharmacy.id));
  const { id, name, email } = account;
  return { user: { id, name, email, role: account.operator ? 'operator' : roleIn(account, pharmacyId) }, pharmacies: mine, pharmacy: mine.find(pharmacy => pharmacy.id === pharmacyId) ?? null };
}

function currentAccount() {
  const stored = readStored();
  const account = stored && accounts.find(row => row.id === stored.userId);
  if (!account || !stored) return null;
  // 쓰는 중에 이 약국 소속이 비활성화되면 서버가 세션을 끝낸다(다음 요청부터 401).
  if (stored.pharmacyId && account.memberships[stored.pharmacyId]?.status !== 'active') { writeStored(null); return null; }
  return { account, stored };
}

/** 계정 관리 가상 API가 쓰는 서버 쪽 세션: 사용자 계정과 선택한 약국. */
export function requireMockMember(): { account: MockAccount; pharmacyId: string; role: UserRole } {
  const current = currentAccount();
  if (!current) throw new ApiError('unauthorized', 401);
  const { pharmacyId } = current.stored;
  if (!pharmacyId) throw new ApiError('forbidden', 403);
  return { account: current.account, pharmacyId, role: roleIn(current.account, pharmacyId) };
}

/**
 * 다른 가상 API(판정 저장·이력 조회)가 부르는 서버 쪽 세션 검사.
 * 로그인하지 않았거나 세션이 만료됐으면 401, 약국을 고르지 않았으면 403.
 */
export function requireMockUser(): SessionUser {
  const current = currentAccount();
  if (!current) throw new ApiError('unauthorized', 401);
  if (!current.stored.pharmacyId) throw new ApiError('forbidden', 403);
  return toSession(current.account, current.stored.pharmacyId).user;
}

/** 운영자 콘솔 가상 API가 쓰는 서버 쪽 권한 검사. 운영자가 아니면 403. */
export function requireMockOperator() {
  const current = currentAccount();
  if (!current) throw new ApiError('unauthorized', 401);
  if (!current.account.operator) throw new ApiError('forbidden', 403);
}

/** 개발용: 서버 쪽 세션을 만료시킨다. 다음 요청부터 401이 된다. */
export function expireMockSession() { writeStored(null); refresh(); }

function checkOnline() { if (!navigator.onLine) throw new ApiError('network', null); }

export async function getSession(): Promise<Session | null> {
  checkOnline();
  await wait(Math.min(authDev.delayMs, 150));
  const current = currentAccount();
  return current ? toSession(current.account, current.stored.pharmacyId) : null;
}

export async function login({ email, password }: Credentials): Promise<Session> {
  checkOnline();
  await wait(authDev.delayMs);
  const key = email.trim().toLowerCase();
  // 실패 횟수 제한(임시값 5회). 프런트는 잠그지 않고 서버 응답(429)만 안내한다.
  if ((failedLogins.get(key) ?? 0) >= MAX_FAILED) throw new ApiError('rate-limited', 429);
  const account = accounts.find(row => row.email === key);
  // 계정이 없을 때와 비밀번호가 틀릴 때 같은 응답을 준다(계정 존재 여부를 드러내지 않음).
  if (!account || account.password !== password) {
    failedLogins.set(key, (failedLogins.get(key) ?? 0) + 1);
    throw new ApiError('unauthorized', 401);
  }
  failedLogins.delete(key);
  const ids = activePharmacyIds(account);
  // 모든 소속이 비활성화된 계정(임시값, 회의 안건 30). 비밀번호가 맞을 때만 알려 준다. 소속이 아예 없는 계정은 S-02에서 안내한다.
  if (ids.length === 0 && Object.keys(account.memberships).length > 0) throw new ApiError('forbidden', 403);
  // 소속 약국이 한 곳이면 서버가 바로 선택한다.
  const pharmacyId = ids.length === 1 ? ids[0] : null;
  writeStored({ userId: account.id, pharmacyId });
  return toSession(account, pharmacyId);
}

export async function logout(): Promise<void> {
  writeStored(null);
  await wait(0);
}

export async function selectPharmacy(pharmacyId: string): Promise<Session> {
  checkOnline();
  await wait(authDev.delayMs);
  const current = currentAccount();
  if (!current) throw new ApiError('unauthorized', 401);
  if (authDev.forbidPharmacy || !activePharmacyIds(current.account).includes(pharmacyId)) throw new ApiError('forbidden', 403);
  writeStored({ userId: current.account.id, pharmacyId });
  return toSession(current.account, pharmacyId);
}

/** 재설정 메일 요청. 계정이 없어도 같은 결과를 돌려준다. */
export async function requestPasswordReset(email: string): Promise<void> {
  checkOnline();
  await wait(authDev.delayMs);
  const account = accounts.find(row => row.email === email.trim().toLowerCase());
  if (!account) return;
  const token = crypto.randomUUID();
  resetTokens.set(token, { userId: account.id, expiresAt: Date.now() + RESET_TTL_MS });
  lastMail = { kind: 'reset', to: account.email, link: `/password-reset/new?token=${token}` };
  refresh();
}

function validToken(token: string) {
  const entry = resetTokens.get(token);
  if (!entry || entry.expiresAt < Date.now()) return null;
  return entry;
}

/** 재설정 링크가 아직 쓸 수 있는지. 만료·사용된 링크는 404로 본다. */
export async function checkResetToken(token: string): Promise<void> {
  checkOnline();
  await wait(Math.min(authDev.delayMs, 150));
  if (!validToken(token)) throw new ApiError('not-found', 404);
}

export async function resetPassword(token: string, password: string): Promise<void> {
  checkOnline();
  await wait(authDev.delayMs);
  const entry = validToken(token);
  if (!entry) throw new ApiError('not-found', 404);
  const account = accounts.find(row => row.id === entry.userId);
  if (!account) throw new ApiError('not-found', 404);
  account.password = password;
  resetTokens.delete(token);
  failedLogins.delete(account.email);
  if (lastMail?.link.endsWith(token)) lastMail = null;
  // 비밀번호를 바꾸면 그 계정의 기존 세션을 끝낸다(다른 탭·기기 포함이라고 가정).
  if (readStored()?.userId === account.id) writeStored(null);
  refresh();
}
