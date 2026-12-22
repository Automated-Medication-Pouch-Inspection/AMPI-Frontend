import { Button } from 'antd';
import { useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { usePageTitle } from '../../../hooks/usePageTitle';
import { ApiError } from '../../../lib/api/client';
import { selectPharmacy } from '../api';
import { OPERATOR_HOME, safeReturnPath } from '../authRules';
import { setSession, useSession } from '../sessionStore';
import { useSignOut, type LoginState } from '../useSignOut';

// S-02 약국 선택(V1-104). 소속 약국이 두 곳 이상일 때 로그인 후 고른다. 사용자 메뉴의 "약국 변경"으로도 연다.
// 약국마다 버튼 하나: 누르면 바로 들어간다. 소속 여부는 서버가 다시 검사한다(403).
export function PharmacySelectPage() {
  usePageTitle('약국 선택');
  const session = useSession();
  const location = useLocation();
  const navigate = useNavigate();
  const signOut = useSignOut();
  const loginState = location.state as LoginState | null;
  const returnPath = safeReturnPath(loginState?.from);
  const returnState = loginState?.fromState ?? null;
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const errorRef = useRef<HTMLDivElement>(null);

  if (!session) return null;
  // 운영자는 약국에 소속되지 않으므로 고를 약국이 없다.
  if (session.user.role === 'operator') return <Navigate to={OPERATOR_HOME} replace />;
  // 약국이 한 곳뿐이면 고를 것이 없다.
  if (session.pharmacies.length === 1 && session.pharmacy) return <Navigate to={returnPath} replace />;

  async function choose(pharmacyId: string) {
    if (pendingId) return;
    if (pharmacyId === session?.pharmacy?.id) { navigate(returnPath, { replace: true, state: returnState }); return; }
    setPendingId(pharmacyId);
    setError(null);
    try {
      setSession(await selectPharmacy(pharmacyId));
      navigate(returnPath, { replace: true, state: returnState });
    } catch (cause) {
      setPendingId(null);
      const kind = cause instanceof ApiError ? cause.kind : 'server';
      if (kind === 'unauthorized') { signOut('expired'); return; }
      setError(kind === 'forbidden'
        ? '이 약국에 접근할 권한이 없습니다. 소속이 바뀌었을 수 있으니 관리약사에게 확인하세요.'
        : kind === 'network'
          ? '네트워크 연결이 끊겨 약국을 선택하지 못했습니다. 연결을 확인한 뒤 다시 시도하세요.'
          : '서버 오류로 약국을 선택하지 못했습니다. 잠시 후 다시 시도하세요.');
      requestAnimationFrame(() => errorRef.current?.focus());
    }
  }

  if (session.pharmacies.length === 0) {
    return (
      <>
        <h1>약국 선택</h1>
        <p className="notice-inline warning" data-testid="no-pharmacy">소속된 약국이 없습니다. 초대를 받았는지, 소속이 해제되지 않았는지 관리약사에게 확인하세요.</p>
        <p className="auth-links"><Button type="link" onClick={() => signOut('logged-out')}>다른 계정으로 로그인</Button></p>
      </>
    );
  }

  return (
    <>
      <h1>약국 선택</h1>
      <p className="muted">{session.user.name}님은 약국 {session.pharmacies.length}곳에 소속돼 있습니다. 검수할 약국을 고르세요.</p>
      <div ref={errorRef} tabIndex={-1} role="alert" className="save-error-region">
        {error && <div className="save-error" data-testid="pharmacy-error"><strong>약국을 선택하지 못했습니다</strong><span>{error}</span></div>}
      </div>
      <ul className="pharmacy-list" aria-label="소속 약국">
        {session.pharmacies.map(pharmacy => {
          const current = pharmacy.id === session.pharmacy?.id;
          return (
            <li key={pharmacy.id}>
              <Button
                size="large"
                block
                className="pharmacy-option"
                loading={pendingId === pharmacy.id}
                aria-disabled={Boolean(pendingId)}
                onClick={() => void choose(pharmacy.id)}
              >
                <span>{pharmacy.name}</span>
                {current && <span className="muted small">지금 선택됨</span>}
              </Button>
            </li>
          );
        })}
      </ul>
      <p className="auth-links">
        {session.pharmacy
          ? <Button type="link" onClick={() => navigate(returnPath, { state: returnState })}>선택하지 않고 돌아가기</Button>
          : <Button type="link" onClick={() => signOut('logged-out')}>다른 계정으로 로그인</Button>}
      </p>
    </>
  );
}
