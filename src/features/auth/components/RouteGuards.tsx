import { Button, Result, Spin } from 'antd';
import { useEffect } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { OPERATOR_HOME } from '../authRules';
import { loadSession, useAuth } from '../sessionStore';
import type { LoginState } from '../useSignOut';
import { IdleLogout } from './IdleLogout';
import { SessionExpiredDialog } from './SessionExpiredDialog';

// 로그인·약국 선택 여부에 따라 화면을 보낸다. 화면 숨김은 편의일 뿐이고, 데이터 권한은 서버가 검사한다(401·403).

export function SessionLoading() {
  return (
    <div className="auth-loading" role="status">
      <Spin />
      <span>로그인 상태를 확인하는 중…</span>
    </div>
  );
}

export function SessionError() {
  return (
    <main className="auth-loading">
      <Result
        status="warning"
        title="로그인 상태를 확인하지 못했습니다"
        subTitle="네트워크 연결을 확인한 뒤 다시 시도하세요."
        extra={<Button type="primary" onClick={() => void loadSession(true)}>다시 시도</Button>}
      />
    </main>
  );
}

function currentPath(location: ReturnType<typeof useLocation>) {
  return `${location.pathname}${location.search}${location.hash}`;
}

/** 로그인하지 않았으면 로그인 화면으로(돌아올 주소를 기억한다). */
export function RequireAuth() {
  const auth = useAuth();
  const location = useLocation();
  useEffect(() => { void loadSession(); }, []);
  if (auth.status === 'loading') return <SessionLoading />;
  if (auth.status === 'error') return <SessionError />;
  if (auth.status === 'anonymous') {
    const state: LoginState = auth.signOut ? { reason: auth.signOut.reason, from: auth.signOut.from } : { from: currentPath(location) };
    return <Navigate to="/login" replace state={state} />;
  }
  // 로그인한 모든 화면(S-02 포함)에서 자동 로그아웃(V1-103)과 만료 안내가 동작한다.
  return (
    <>
      <Outlet />
      <IdleLogout />
      <SessionExpiredDialog />
    </>
  );
}

/** 약국을 고르지 않았으면 약국 선택(S-02)으로. 약국 화면을 쓰지 않는 운영자는 운영자 콘솔(S-13)로. */
export function RequirePharmacy() {
  const auth = useAuth();
  const location = useLocation();
  if (auth.status !== 'authenticated') return null;
  if (auth.session.user.role === 'operator') return <Navigate to={OPERATOR_HOME} replace />;
  if (!auth.session.pharmacy) return <Navigate to="/select-pharmacy" replace state={{ from: currentPath(location) } satisfies LoginState} />;
  return <Outlet />;
}
