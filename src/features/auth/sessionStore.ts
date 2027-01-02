import { useSyncExternalStore } from 'react';
import { setUnauthorizedHandler } from '../../lib/api/client';
import { fetchSession, logout } from './api';
import { LEAVE_GRACE_MS } from './authRules';
import { leftUnused, onSignInElsewhere, shareLeft } from './tabSync';
import type { Session, SignOutReason } from './types';

// 로그인 세션(메모리). 새로고침하면 fetchSession으로 서버에 다시 묻는다. 세션은 브라우저 저장소에 쓰지 않는다.

export type AuthState =
  | { status: 'loading' }
  | { status: 'error' }
  /** signOut: 이 탭에서 로그아웃한 이유와 돌아갈 주소. 없으면 처음부터 로그인하지 않은 상태. */
  /** logoutFailed: 서버에 로그아웃이 닿지 않아 로그인 쿠키가 남아 있을 수 있다. */
  | { status: 'anonymous'; signOut?: { reason: SignOutReason; from?: string }; logoutFailed?: boolean }
  /** expired: 화면을 쓰는 중에 서버가 401을 돌려줬다. 다시 로그인하라는 창을 띄운다. */
  | { status: 'authenticated'; session: Session; expired: boolean };

let state: AuthState = { status: 'loading' };
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

function set(next: AuthState) { state = next; listeners.forEach(listener => listener()); }
const subscribeAuth = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const getAuthState = () => state;

/** 지금 고른 약국. 로그인하지 않았거나 아직 고르지 않았으면 null */
export const currentPharmacy = () => state.status === 'authenticated' ? state.session.pharmacy : null;

/** 약국이 바뀌거나 로그아웃하면 부른다. 화면이 다시 그려지기 전이라, 이전 약국의 데이터와 요청을 먼저 버릴 수 있다. */
export function onPharmacyChange(listener: () => void) {
  let known = currentPharmacy()?.id;
  subscribeAuth(() => {
    const next = currentPharmacy()?.id;
    if (next === known) return;
    known = next;
    listener();
  });
}

/** 로그인 화면에 나와 시간을 세다가 탭을 닫았으면, 다음에 열 때 그 로그인을 이어 쓰지 않고 끝낸다(StillSignedIn). */
async function endIfLeft(session: Session | null) {
  const now = Date.now();
  const leftAt = leftUnused(now);
  if (!session || leftAt === null || now - leftAt < LEAVE_GRACE_MS) return session;
  await logout();
  shareLeft(null);
  return null;
}

/** 앱을 열 때 한 번 서버에 세션을 묻는다. 실패하면 다시 시도할 수 있다. */
export function loadSession(force = false) {
  if (loading && !force) return loading;
  if (force) set({ status: 'loading' });
  loading = fetchSession()
    .then(endIfLeft)
    .then(session => set(session ? { status: 'authenticated', session, expired: false } : { status: 'anonymous' }))
    .catch(() => { loading = null; set({ status: 'error' }); });
  return loading;
}

export function setSession(session: Session) { set({ status: 'authenticated', session, expired: false }); }

/** 이 탭에서 로그인한 사람의 세션인지. 로그인 쿠키는 탭끼리 함께 써서, 서버에 다시 물으면 다른 탭에서 로그인한 사람이 올 수 있다. */
export function isMine(session: Session | null): session is Session {
  return state.status === 'authenticated' && session?.user.id === state.session.user.id;
}

/**
 * 화면을 그대로 둔 채 서버에 세션을 다시 묻는다(예: 계정 관리에서 내 역할을 바꾼 뒤).
 * 로딩 화면을 띄우지 않는다. 세션이 끝났거나 다른 사람의 로그인으로 바뀌었으면 만료 창을 띄운다.
 */
export async function refreshSession() {
  const session = await fetchSession();
  if (isMine(session)) setSession(session);
  else markExpired();
}
/**
 * 로그아웃 상태로 바꾼다. 로그인 화면으로 보내는 일은 RequireAuth가 이 값을 보고 한다
 * (세션 저장소 갱신이 라우터 이동보다 먼저 그려지므로, 이동 state를 여기서 함께 넘긴다).
 */
export function clearSession(signOut?: { reason: SignOutReason; from?: string }) { set({ status: 'anonymous', signOut }); }

/** 서버 로그아웃 실패 여부. 그사이 다시 로그인했으면 새 세션이 앞 세션을 대신하므로 알리지 않는다. */
export function setLogoutFailed(logoutFailed: boolean) {
  if (state.status === 'anonymous') set({ ...state, logoutFailed });
}

/** 401을 받으면 세션 만료 창을 띄운다. 로그인 화면으로 바로 보내지 않아 입력 중인 내용을 볼 수 있게 한다. */
export function markExpired() {
  if (state.status === 'authenticated' && !state.expired) set({ ...state, expired: true });
}

setUnauthorizedHandler(markExpired);
onSignInElsewhere(() => {
  // 남아 있던 로그인은 새 로그인이 대신했다. 로그인 화면의 경고와 다시 시도를 거둔다.
  if (state.status === 'anonymous' && state.logoutFailed) setLogoutFailed(false);
  // 다른 사람이 로그인했으면 이 탭에서 저장한 것이 그 사람 이름으로 남는다. 이 탭의 로그인은 서버가 끝냈으므로 만료로 알린다.
  // 누구인지 확인하지 못해도 이어 쓰지 않는다.
  if (state.status === 'authenticated' && !state.expired) fetchSession().then(session => { if (!isMine(session)) markExpired(); }, markExpired);
});

export function useAuth() { return useSyncExternalStore(subscribeAuth, getAuthState, getAuthState); }

/** 로그인한 세션. 로그인하지 않았거나 확인하는 중이면 null(RequirePharmacy 안에서는 항상 있다). */
export function useSession(): Session | null {
  const auth = useAuth();
  return auth.status === 'authenticated' ? auth.session : null;
}
