import { ApiError } from '../lib/api/client';
import type { Credentials, Pharmacy, Session, SessionUser } from '../features/auth/types';

// 개발 전용 가상 인증 서버. 서버 연동 시 features/auth/api.ts가 이 파일 대신 실제 요청을 쓴다.
//
// 세션 유지: 실제 서버는 httpOnly 쿠키로 세션을 유지한다고 가정한다(브라우저 코드는 쿠키를 읽지 못한다).
// 가상 서버는 그 쿠키 대신 sessionStorage에 "사용자 ID·약국 ID"만 둔다. 비밀번호·토큰은 어디에도 저장하지 않는다.
// 탭을 닫으면 지워지고, 새로고침하면 남는다(쿠키 세션과 비슷하게).
// 아래 계정·비밀번호는 시연용 테스트 값이다. 실제 계정이 아니다.

const SESSION_KEY = 'medilux-mock-session';
export const DEMO_PASSWORD = 'medilux123';

interface MockAccount extends SessionUser { password: string; pharmacyIds: string[] }

const pharmacies: Pharmacy[] = [
  { id: 'ph-medi', name: '메디약국' },
  { id: 'ph-hana', name: '하나약국' },
];

const accounts: MockAccount[] = [
  // 소속 약국이 두 곳 → 로그인 후 S-02 약국 선택
  { id: 'u-kim', name: '김약사', email: 'kim@medilux.test', role: 'manager', password: DEMO_PASSWORD, pharmacyIds: ['ph-medi', 'ph-hana'] },
  // 소속 약국이 한 곳 → 바로 들어간다
  { id: 'u-choi', name: '최약사', email: 'choi@medilux.test', role: 'pharmacist', password: DEMO_PASSWORD, pharmacyIds: ['ph-medi'] },
  // 소속 약국이 없음(소속 해제) → S-02에서 안내
  { id: 'u-han', name: '한약사', email: 'han@medilux.test', role: 'pharmacist', password: DEMO_PASSWORD, pharmacyIds: [] },
];

export const demoAccounts = accounts.map(({ email, name, pharmacyIds }) => ({ email, name, pharmacyCount: pharmacyIds.length }));

interface StoredSession { userId: string; pharmacyId: string | null }

export interface AuthDevOptions {
  /** 응답 지연(ms) */
  delayMs: number;
  /** 약국 선택을 권한 없음(403)으로 거부한다(소속이 해제된 약국 재현). */
  forbidPharmacy: boolean;
}

let authDev: AuthDevOptions = { delayMs: 400, forbidPharmacy: false };
const failedLogins = new Map<string, number>();
/** 비밀번호 재설정 토큰(메모리). 실제로는 서버가 메일로 보낸다. */
const resetTokens = new Map<string, { userId: string; expiresAt: number }>();
/** 가상 메일함: 개발 화면에서 재설정 링크를 열 수 있게 마지막 메일을 보여 준다. */
interface MockMail { to: string; link: string }
let lastMail: MockMail | null = null;
const listeners = new Set<() => void>();

const MAX_FAILED = 5;
const RESET_TTL_MS = 30 * 60 * 1000;

function emit() { listeners.forEach(listener => listener()); }
export function subscribeMockAuth(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }

let snapshot: { dev: AuthDevOptions; lastMail: MockMail | null } = { dev: authDev, lastMail };
export function getMockAuthSnapshot() { return snapshot; }
function refresh() { snapshot = { dev: authDev, lastMail }; emit(); }

export function setAuthDevOptions(patch: Partial<AuthDevOptions>) { authDev = { ...authDev, ...patch }; refresh(); }

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

function readStored(): StoredSession | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredSession>;
    return typeof parsed.userId === 'string' ? { userId: parsed.userId, pharmacyId: parsed.pharmacyId ?? null } : null;
  } catch {
    return null;
  }
}

function writeStored(next: StoredSession | null) {
  try {
    if (next) sessionStorage.setItem(SESSION_KEY, JSON.stringify(next));
    else sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // 저장소를 쓸 수 없는 환경(사생활 보호 모드 등)에서는 새로고침하면 로그아웃된다.
  }
}

function toSession(account: MockAccount, pharmacyId: string | null): Session {
  const mine = pharmacies.filter(pharmacy => account.pharmacyIds.includes(pharmacy.id));
  const { id, name, email, role } = account;
  return { user: { id, name, email, role }, pharmacies: mine, pharmacy: mine.find(pharmacy => pharmacy.id === pharmacyId) ?? null };
}

function currentAccount() {
  const stored = readStored();
  const account = stored && accounts.find(row => row.id === stored.userId);
  return account && stored ? { account, stored } : null;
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
  // 소속 약국이 한 곳이면 서버가 바로 선택한다.
  const pharmacyId = account.pharmacyIds.length === 1 ? account.pharmacyIds[0] : null;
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
  if (authDev.forbidPharmacy || !current.account.pharmacyIds.includes(pharmacyId)) throw new ApiError('forbidden', 403);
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
  lastMail = { to: account.email, link: `/password-reset/new?token=${token}` };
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
