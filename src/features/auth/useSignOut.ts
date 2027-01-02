import { useCallback } from 'react';
import { useLocation } from 'react-router-dom';
import { logout, signedInSinceLogout } from './api';
import { clearSession, setLogoutFailed } from './sessionStore';
import type { SignOutReason } from './types';

export interface LoginState {
  reason?: SignOutReason;
  from?: string;
  /** 돌아갈 화면의 location.state(예: S-04 진입 경로). 약국 변경 후 그대로 돌려준다. */
  fromState?: unknown;
  /** 이 로그인 화면에서 로그인해 들어갔다. 뒤로 가기로 돌아오면 바로 들여보내지 않고 StillSignedIn을 보여 준다. */
  entered?: boolean;
}

/**
 * 로그아웃한다. 로그인 화면으로 보내는 일은 RequireAuth가 한다.
 * 자동 로그아웃·만료면 지금 주소를 기억해 다시 로그인한 뒤 돌아온다.
 * 직접 로그아웃하면 돌아갈 주소를 남기지 않는다(다음 사람이 앞 사람 화면으로 들어가지 않도록).
 */
export function useSignOut() {
  const location = useLocation();
  return useCallback((reason: SignOutReason) => {
    const from = reason === 'idle' || reason === 'expired' ? `${location.pathname}${location.search}${location.hash}` : undefined;
    // 서버 응답을 기다리지 않는다. 실패해도 화면은 로그아웃 상태로 두고, 로그인 화면에서 알린다.
    // 만료됐으면 끝낼 로그인이 없다. 보내면 그사이 다른 탭에서 새로 한 로그인이 끝난다.
    if (reason !== 'expired') logout().catch(() => setLogoutFailed(!signedInSinceLogout()));
    clearSession({ reason, from });
  }, [location]);
}
