import { Outlet } from 'react-router-dom';
import { BrandLink } from '../../../components/layout/BrandLink';
import { serverMode } from '../../../lib/api/mode';
import { DevAuthPanel } from '../../../mocks/DevAuthPanel';

// 로그인 전 화면(S-01·S-01R·S-02) 공통 틀. 상단바·장비 요약·알림은 로그인한 뒤에만 보인다.
// 네트워크 끊김은 판정 화면용 배너 대신 각 화면의 요청 오류 문구로 알린다.
export function AuthLayout() {
  return (
    <div className="auth-shell">
      <header className="auth-header">
        <BrandLink />
        <BrandLink className="brand mobile-brand" />
        <span className="product-name">약포장 검수</span>
      </header>
      <main id="main-content" className="auth-main" tabIndex={-1}>
        <div className="auth-card">
          <Outlet />
        </div>
        {import.meta.env.DEV && !serverMode && <DevAuthPanel />}
      </main>
    </div>
  );
}
