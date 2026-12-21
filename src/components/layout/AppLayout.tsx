import type { MouseEvent } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { navigation, upcomingNavigation } from '../../constants/navigation';
import { requestLeave } from '../ui/leaveGuard';
import { DemoNotice } from '../ui/DemoNotice';
import { ConnectionBanner } from '../ui/ConnectionBanner';
import { FlashNotice } from '../ui/FlashNotice';
import { useRealtimeSync } from '../../app/useRealtimeSync';
import { setAlertSound, useAlerts } from '../../features/alerts/alertStore';
import { AlertPopup } from '../../features/alerts/components/AlertPopup';
import { DeviceStatusBanners } from '../../features/alerts/components/DeviceStatusBanners';
import { summarizeDevices } from '../../features/inspections/deviceStatus';
import { useDevices, useUnconfirmedCount } from '../../features/inspections/useInspectionStore';
import { DevMockPanel } from '../../mocks/DevMockPanel';
import { UserMenu } from '../../features/auth/components/UserMenu';
import { settingsEntry } from '../../features/settings/settingsEntry';
import { useSession } from '../../features/auth/sessionStore';

export function AppLayout() {
  useRealtimeSync();
  const unconfirmed = useUnconfirmedCount();
  const summary = summarizeDevices(useDevices());
  const { soundOn, popupOn } = useAlerts();
  const location = useLocation();
  const navigate = useNavigate();

  /** 저장하지 않은 판정이 있으면 S-04의 확인 창을 거친다. 새 탭으로 여는 클릭은 막지 않는다. */
  function openAlertSettings(event: MouseEvent<HTMLAnchorElement>) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    requestLeave(() => navigate('/settings/notifications', { state: settingsEntry(location) }));
  }
  const pharmacy = useSession()?.pharmacy;

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">본문으로 이동</a>
      <header className="topbar">
        <div className="topbar-main">
          <div className="topbar-brand">
            <strong className="brand" translate="no">MEDILUX</strong>
            <span className="product-name">약포장 검수</span>
          </div>
          <div className="topbar-right">
            <span className="pharmacy" data-testid="topbar-pharmacy">{pharmacy?.name}</span>
            {/* 장비 요약을 누르면 장비 상태(S-06)로 간다. */}
            <Link to="/devices" className={`device-summary ${summary.tone}`} data-testid="topbar-devices">{summary.text}</Link>
            <button
              type="button"
              role="switch"
              aria-checked={soundOn}
              aria-label="알림음"
              className={`sound-toggle ${soundOn ? '' : 'off'}`}
              onClick={() => setAlertSound(!soundOn)}
            >
              알림음 {soundOn ? '켜짐' : '꺼짐'}
            </button>
            {/* 공용 PC에서 누가 팝업을 껐는지 모르고 이상 건을 놓치지 않도록, 꺼진 동안에는 모든 화면에 표시한다. */}
            {!popupOn && <Link to="/settings/notifications" onClick={openAlertSettings} className="popup-off-link" data-testid="topbar-popup-off">팝업 알림 꺼짐</Link>}
            <span className="unconfirmed-badge" aria-label={`미확인 ${unconfirmed}건`} data-testid="topbar-unconfirmed">
              미확인 <b>{unconfirmed}</b>건
            </span>
            <UserMenu />
          </div>
        </div>
        <nav className="topnav" aria-label="주 메뉴">
          {navigation.map(item => <NavLink key={item.path} to={item.path}>{item.label}</NavLink>)}
          {upcomingNavigation.map(label => (
            <span key={label} className="nav-placeholder" aria-disabled="true" title="이후 단계에서 제공">{label}</span>
          ))}
        </nav>
      </header>
      <ConnectionBanner />
      <AlertPopup />
      <main id="main-content" className="main-content" tabIndex={-1}>
        <DemoNotice />
        <DeviceStatusBanners />
        <FlashNotice />
        <Outlet />
        {import.meta.env.DEV && <DevMockPanel />}
      </main>
    </div>
  );
}
