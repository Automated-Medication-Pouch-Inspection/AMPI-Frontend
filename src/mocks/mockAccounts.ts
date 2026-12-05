import { ApiError } from '../lib/api/client';
import type { UserRole } from '../features/auth/types';
import type { AcceptInviteInput, Account, AccountConflictReason, Invitation, InviteInput } from '../features/accounts/types';
import { accounts, getMockAuthSnapshot, pharmacies, refresh, requireMockMember, setLastMail, getLastMail, wait, type MockAccount } from './mockAuth';

// 개발 전용 가상 계정 관리 서버(S-09). 계정은 mockAuth.ts의 목록을 같이 쓴다(로그인·세션과 같은 데이터).
// 서버 연동 시 features/accounts/api.ts가 이 파일 대신 실제 요청을 쓴다.
// 권한은 여기(서버)가 검사한다: 선택한 약국의 관리약사만 쓸 수 있다(403). 화면 숨김으로 대신하지 않는다.

/** 임시값(회의 안건 28): 초대 링크 7일, 한 번만 사용, 다시 보내면 이전 링크는 무효. */
export const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

interface MockInvite { id: string; email: string; role: UserRole; pharmacyId: string; token: string; expiresAt: number }

let invites: MockInvite[] = [
  { id: 'inv-seed', email: 'new@medilux.test', role: 'pharmacist', pharmacyId: 'ph-medi', token: crypto.randomUUID(), expiresAt: Date.now() + INVITE_TTL_MS },
];
let seq = 1;

const conflict = (reason: AccountConflictReason) => new ApiError('conflict', 409, undefined, { reason });
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const statusOrder = { active: 0, invited: 1, inactive: 2 } as const;

async function call() {
  if (!navigator.onLine) throw new ApiError('network', null);
  await wait(getMockAuthSnapshot().dev.delayMs);
  if (getMockAuthSnapshot().dev.failAccounts) throw new ApiError('server', 500);
}

/** 선택한 약국의 관리약사인지 서버가 검사한다. */
function requireManager() {
  const member = requireMockMember();
  if (member.role !== 'manager') throw new ApiError('forbidden', 403);
  return member;
}

function activeManagers(pharmacyId: string) {
  return accounts.filter(account => account.memberships[pharmacyId]?.role === 'manager' && account.memberships[pharmacyId]?.status === 'active');
}

function findMember(pharmacyId: string, accountId: string): MockAccount {
  const account = accounts.find(row => row.id === accountId && row.memberships[pharmacyId]);
  if (!account) throw new ApiError('not-found', 404);
  return account;
}

function listFor(pharmacyId: string): Account[] {
  const members: Account[] = accounts
    .filter(account => account.memberships[pharmacyId])
    .map(account => ({ id: account.id, name: account.name, email: account.email, role: account.memberships[pharmacyId].role, status: account.memberships[pharmacyId].status }));
  const pending: Account[] = invites
    .filter(invite => invite.pharmacyId === pharmacyId)
    .map(invite => ({ id: invite.id, name: null, email: invite.email, role: invite.role, status: 'invited', inviteExpiresAt: new Date(invite.expiresAt).toISOString() }));
  return [...members, ...pending].sort((a, b) => statusOrder[a.status] - statusOrder[b.status] || (a.name ?? a.email).localeCompare(b.name ?? b.email, 'ko'));
}

function mailInvite(invite: MockInvite) {
  setLastMail({ kind: 'invite', to: invite.email, link: `/invite?token=${invite.token}` });
}

export async function listAccounts(): Promise<Account[]> {
  await call();
  return listFor(requireManager().pharmacyId);
}

export async function inviteAccount({ email, role }: InviteInput): Promise<Account[]> {
  await call();
  const { pharmacyId } = requireManager();
  const key = email.trim().toLowerCase();
  if (!EMAIL_PATTERN.test(key)) throw new ApiError('validation', 422);
  // 다른 약국에 이미 있는 계정을 이 약국에 들이는 흐름은 이번 범위 밖(회의 안건 31). 가상 서버는 처음 보는 이메일만 받는다.
  if (accounts.some(account => account.email === key)) throw conflict('exists');
  if (invites.some(invite => invite.email === key && invite.pharmacyId === pharmacyId)) throw conflict('already-invited');
  // 다른 약국이 이미 초대한 이메일도 받지 않는다(두 초대를 모두 수락하면 같은 이메일 계정이 둘 생긴다. 회의 안건 31).
  if (invites.some(invite => invite.email === key)) throw conflict('exists');
  const invite: MockInvite = { id: `inv-${seq++}`, email: key, role, pharmacyId, token: crypto.randomUUID(), expiresAt: Date.now() + INVITE_TTL_MS };
  invites = [...invites, invite];
  mailInvite(invite);
  return listFor(pharmacyId);
}

export async function resendInvite(inviteId: string): Promise<Account[]> {
  await call();
  const { pharmacyId } = requireManager();
  const found = invites.find(invite => invite.id === inviteId && invite.pharmacyId === pharmacyId);
  if (!found) throw new ApiError('not-found', 404);
  // 새 링크를 만들고 이전 링크는 버린다.
  const next = { ...found, token: crypto.randomUUID(), expiresAt: Date.now() + INVITE_TTL_MS };
  invites = invites.map(invite => (invite.id === inviteId ? next : invite));
  mailInvite(next);
  return listFor(pharmacyId);
}

export async function cancelInvite(inviteId: string): Promise<Account[]> {
  await call();
  const { pharmacyId } = requireManager();
  const found = invites.find(invite => invite.id === inviteId && invite.pharmacyId === pharmacyId);
  if (!found) throw new ApiError('not-found', 404);
  invites = invites.filter(invite => invite.id !== inviteId);
  if (getLastMail()?.link.endsWith(found.token)) setLastMail(null);
  return listFor(pharmacyId);
}

export async function changeRole(accountId: string, role: UserRole): Promise<Account[]> {
  await call();
  const { pharmacyId } = requireManager();
  const account = findMember(pharmacyId, accountId);
  const membership = account.memberships[pharmacyId];
  if (membership.status !== 'active') throw new ApiError('not-found', 404);
  // 마지막 관리약사는 약사로 바꿀 수 없다(약국에 관리약사가 한 명은 남아야 한다). 본인도 같다.
  if (membership.role === 'manager' && role === 'pharmacist' && activeManagers(pharmacyId).length <= 1) throw conflict('last-manager');
  account.memberships[pharmacyId] = { ...membership, role };
  refresh();
  return listFor(pharmacyId);
}

/** 삭제 대신 비활성화(V1-108). 판정 기록(이름)은 그대로 남는다. 이 약국 소속만 비활성화한다. */
export async function deactivateAccount(accountId: string): Promise<Account[]> {
  await call();
  const { pharmacyId, account: me } = requireManager();
  const account = findMember(pharmacyId, accountId);
  const membership = account.memberships[pharmacyId];
  // 본인은 비활성화할 수 없다(임시값, 회의 안건 29). 다른 관리약사가 해야 한다.
  if (account.id === me.id) throw conflict('self');
  if (membership.role === 'manager' && membership.status === 'active' && activeManagers(pharmacyId).length <= 1) throw conflict('last-manager');
  account.memberships[pharmacyId] = { ...membership, status: 'inactive' };
  refresh();
  return listFor(pharmacyId);
}

export async function reactivateAccount(accountId: string): Promise<Account[]> {
  await call();
  const { pharmacyId } = requireManager();
  const account = findMember(pharmacyId, accountId);
  account.memberships[pharmacyId] = { ...account.memberships[pharmacyId], status: 'active' };
  refresh();
  return listFor(pharmacyId);
}

function validInvite(token: string) {
  const invite = invites.find(row => row.token === token);
  return invite && invite.expiresAt > Date.now() ? invite : null;
}

/** 초대 링크 확인(로그인 없이). 만료·취소·사용된 링크는 404. */
export async function checkInvite(token: string): Promise<Invitation> {
  if (!navigator.onLine) throw new ApiError('network', null);
  await wait(Math.min(getMockAuthSnapshot().dev.delayMs, 150));
  const invite = validInvite(token);
  if (!invite) throw new ApiError('not-found', 404);
  return { email: invite.email, role: invite.role, pharmacyName: pharmacies.find(row => row.id === invite.pharmacyId)?.name ?? '' };
}

/** 초대 수락: 이름·비밀번호를 정하면 계정이 활성화된다(V1-106). */
export async function acceptInvite(token: string, { name, password }: AcceptInviteInput): Promise<void> {
  if (!navigator.onLine) throw new ApiError('network', null);
  await wait(getMockAuthSnapshot().dev.delayMs);
  const invite = validInvite(token);
  if (!invite) throw new ApiError('not-found', 404);
  // 그 사이 같은 이메일 계정이 생겼으면 이 링크는 쓸 수 없다(중복 계정 방지).
  if (accounts.some(account => account.email === invite.email)) throw new ApiError('not-found', 404);
  const trimmed = name.trim();
  if (!trimmed || trimmed.length > 30 || password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) throw new ApiError('validation', 422);
  accounts.push({ id: `u-${invite.id}`, name: trimmed, email: invite.email, password, memberships: { [invite.pharmacyId]: { role: invite.role, status: 'active' } } });
  invites = invites.filter(row => row.id !== invite.id);
  if (getLastMail()?.link.endsWith(token)) setLastMail(null);
  refresh();
}

/** 개발용: 대기 중인 초대 링크를 모두 만료시킨다. */
export function expireMockInvites() {
  invites = invites.map(invite => ({ ...invite, expiresAt: Date.now() - 1000 }));
  refresh();
}
