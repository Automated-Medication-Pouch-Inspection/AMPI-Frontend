import { Alert, Button, Result, Skeleton } from 'antd';
import { useState } from 'react';
import { Link, Outlet } from 'react-router-dom';
import { BrandLink } from '../../../components/layout/BrandLink';
import { ConnectionBanner } from '../../../components/ui/ConnectionBanner';
import { DemoNotice } from '../../../components/ui/DemoNotice';
import { useApiData } from '../../../hooks/useApiData';
import { usePageTitle } from '../../../hooks/usePageTitle';
import { DevMockPanel } from '../../../mocks/DevMockPanel';
import { formatTime } from '../../../utils/formatDate';
import { UserMenu } from '../../auth/components/UserMenu';
import { useSession } from '../../auth/sessionStore';
import { loadFailureMessage, summarize } from '../adminRules';
import { fetchAdminOverview } from '../api';
import type { AdminOverview } from '../types';

// S-13 운영자 콘솔 공통 틀. 약국 화면의 상단바(미확인 건수·알림음·상단 탭)는 한 약국 기준이라 쓰지 않는다(임시값, 회의 안건 51).
// 장비 현황은 여기서 한 번 불러와 목록·원격 점검 화면이 함께 쓴다. 두 화면과 상단바의 수가 서로 어긋나지 않는다.
// 실시간이 아니므로 기준 시각을 항상 보여 준다. 새로고침이 실패하면 마지막으로 받은 값을 그 시각과 함께 남긴다.
export function AdminLayout() {
  const { state, reload } = useApiData(fetchAdminOverview);
  const [last, setLast] = useState<AdminOverview | null>(null);
  if (state.status === 'ready' && state.data !== last) setLast(state.data);
  const loading = state.status === 'loading';
  const forbidden = state.status === 'error' && state.kind === 'forbidden';
  // 권한이 없어졌으면 전에 받은 값도 보여 주지 않는다.
  const overview = forbidden ? null : last;
  const check = overview ? summarize(overview.devices).check : 0;

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">본문으로 이동</a>
      <header className="topbar">
        <div className="topbar-main">
          <div className="topbar-brand">
            <BrandLink />
            <span className="product-name">운영자 콘솔</span>
          </div>
          <div className="topbar-right">
            {overview && (
              <>
                <span className="pharmacy">전체 약국</span>
                <Link to="/admin?status=check" className={`device-summary ${check ? 'danger' : ''}`} data-testid="admin-topbar-check">점검 필요 {check}대</Link>
              </>
            )}
            <UserMenu />
          </div>
        </div>
      </header>
      <ConnectionBanner detail="연결될 때까지 장비 상태를 새로 불러올 수 없습니다." />
      <main id="main-content" className="main-content" tabIndex={-1}>
        <DemoNotice />
        {forbidden ? <AdminForbidden /> : (
          <>
            <div className="admin-refresh">
              <p role="status" className="muted num" data-testid="admin-status">
                {loading ? '장비 상태를 불러오는 중…' : overview ? `${formatTime(overview.generatedAt)} 기준 · 자동으로 바뀌지 않습니다` : ''}
              </p>
              {/* 불러오는 동안에도 포커스를 잃지 않도록 disabled 대신 aria-disabled를 쓴다. */}
              <Button aria-disabled={loading} className={loading ? 'is-busy' : undefined} onClick={() => { if (!loading) reload(); }}>새로고침</Button>
            </div>
            {state.status === 'error' && overview && (
              <Alert
                type="warning"
                showIcon
                message="장비 상태를 새로 불러오지 못했습니다"
                description={`${loadFailureMessage(state.kind)} 아래는 ${formatTime(overview.generatedAt)} 기준입니다.`}
                data-testid="admin-stale"
              />
            )}
            {overview ? <Outlet context={overview} /> : <AdminPending error={state.status === 'error' ? loadFailureMessage(state.kind) : null} />}
          </>
        )}
        {import.meta.env.DEV && <DevMockPanel />}
      </main>
    </div>
  );
}

/** 처음 불러오는 중이거나, 한 번도 받지 못하고 실패했을 때. 다시 시도는 위의 새로고침 버튼으로 한다. */
function AdminPending({ error }: { error: string | null }) {
  usePageTitle('운영자 콘솔');
  return (
    <div className="screen-stack">
      <h1>운영자 콘솔</h1>
      <section className="panel" aria-label="전체 장비 상태" aria-busy={!error}>
        {error
          ? <Alert type="error" showIcon message="장비 상태를 불러오지 못했습니다" description={`${error} 위의 “새로고침”을 누르면 다시 불러옵니다.`} data-testid="admin-error" />
          : <Skeleton active title={false} paragraph={{ rows: 6 }} />}
      </section>
    </div>
  );
}

function AdminForbidden() {
  usePageTitle('운영자 콘솔 권한 없음');
  const operator = useSession()?.user.role === 'operator';
  return (
    <Result
      status="403"
      title={<h1 className="result-title">운영자만 운영자 콘솔을 볼 수 있습니다</h1>}
      subTitle={operator ? '운영자 권한이 해제됐을 수 있습니다. 로그아웃한 뒤 다시 로그인하세요.' : '약국 장비는 장비 상태 화면에서 확인하세요.'}
      extra={operator ? undefined : <Link className="button-link primary" to="/devices">장비 상태로</Link>}
    />
  );
}
