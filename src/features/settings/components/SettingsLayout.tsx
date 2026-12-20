import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useSession } from '../../auth/sessionStore';
import { settingsReturn } from '../settingsEntry';

// 설정 공통 틀: 이전 화면 복귀, 설정 메뉴(S-10·S-12).
// 구독은 관리약사에게만 보인다(D-013). 메뉴 숨김은 편의일 뿐이고, 권한은 서버가 검사한다(403).
export function SettingsLayout() {
  const location = useLocation();
  const manager = useSession()?.user.role === 'manager';
  const back = settingsReturn(location.state);
  return (
    <div className="screen-stack">
      <div className="settings-bar">
        <Link className="back-link" to={back.to} state={back.state}><span aria-hidden="true">←&nbsp;</span>{back.label}</Link>
        <nav className="settings-nav" aria-label="설정 메뉴">
          {/* state를 이어 주어 메뉴를 옮겨도 처음 들어온 화면으로 돌아간다. */}
          <NavLink to="/settings/notifications" state={location.state}>알림 및 개인정보</NavLink>
          {manager && <NavLink to="/settings/subscription" state={location.state}>구독 및 라이선스</NavLink>}
        </nav>
      </div>
      <Outlet />
    </div>
  );
}
