import { BarChartOutlined, DesktopOutlined, HistoryOutlined, ScanOutlined } from '@ant-design/icons';
import type { MouseEvent } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { navigation } from '../../constants/navigation';
import { hasUnsavedInput, requestLeave } from '../ui/leaveGuard';
import { DemoNotice } from '../ui/DemoNotice';
import { ConnectionBanner } from '../ui/ConnectionBanner';
import { ExitHeldDialog } from '../ui/ExitHeldDialog';
import { FlashNotice } from '../ui/FlashNotice';
import { useRealtimeSync } from '../../app/useRealtimeSync';
import { setAlertSound, useAlerts } from '../../features/alerts/alertStore';
import { AlertPopup } from '../../features/alerts/components/AlertPopup';
import { DeviceStatusBanners } from '../../features/alerts/components/DeviceStatusBanners';
import { summarizeDevices } from '../../features/inspections/deviceStatus';
import { FeedConnectionBanner } from '../../features/inspections/components/FeedConnectionBanner';
import { useLiveData } from '../../features/inspections/useInspectionStore';
import { serverMode } from '../../lib/api/mode';
import { DevMockPanel } from '../../mocks/DevMockPanel';
import { UserMenu } from '../../features/auth/components/UserMenu';
import { settingsEntry } from '../../features/settings/settingsEntry';
import { useSession } from '../../features/auth/sessionStore';

const tabIcons = {
  '/live': ScanOutlined,
  '/history': HistoryOutlined,
  '/devices': DesktopOutlined,
  '/stats': BarChartOutlined,
};

/** S-03이 이 값을 보고 "확인이 필요한 약포지" 목록으로 스크롤하고 포커스를 옮긴다(UnconfirmedList). */
const unconfirmedListState = { focus: 'unconfirmed' };

/** 실시간 연결을 여닫는다. 화면에는 아무것도 그리지 않는다. */
function RealtimeSync() {
  useRealtimeSync();
  return null;
}

/** 상단바의 장비 요약·알림음·미확인 건수. 실시간 검수 데이터를 쓴다. */
function LiveStatus() {
  const { counts, devices } = useLiveData();
  // 서버에서 아직 받지 못했으면 0건으로 보이지 않게 한다.
  const unconfirmed = counts?.total.unconfirmed;
  const summary = counts ? summarizeDevices(devices) : { text: '장비 상태 확인 중', tone: 'info' };
  const { soundOn, popupOn } = useAlerts();
  const location = useLocation();
  const navigate = useNavigate();

  /** 저장하지 않은 판정이 있으면 S-04의 확인 창을 거친다. 새 탭으로 여는 클릭은 막지 않는다. */
  function openAlertSettings(event: MouseEvent<HTMLAnchorElement>) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    requestLeave(() => navigate('/settings/notifications', { state: settingsEntry(location) }));
  }

  /** 저장하지 않은 판정이 있을 때만 끼어든다. 평소에는 Link가 이동하므로 같은 화면에서 연달아 눌러도 방문 기록이 쌓이지 않는다. */
  function openUnconfirmedList(event: MouseEvent<HTMLAnchorElement>) {
    if (!hasUnsavedInput() || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    requestLeave(() => navigate('/live', { state: unconfirmedListState }));
  }

  return (
    <>
      {/* 장비 요약을 누르면 장비 상태(S-06)로 간다. */}
      <Link to="/devices" className={`device-summary ${summary.tone}`} data-testid="topbar-devices">{summary.text}</Link>
      <button
        type="button"
        role="switch"
        aria-checked={soundOn}
        aria-label="알림음"
        className={`sound-toggle ${soundOn ? 'on' : 'off'}`}
        onClick={() => setAlertSound(!soundOn)}
      >
        알림음 {soundOn ? '켜짐' : '꺼짐'}
      </button>
      {/* 공용 PC에서 누가 팝업을 껐는지 모르고 이상 건을 놓치지 않도록, 꺼진 동안에는 모든 화면에 표시한다. */}
      {!popupOn && <Link to="/settings/notifications" onClick={openAlertSettings} className="popup-off-link" data-testid="topbar-popup-off">팝업 알림 꺼짐</Link>}
      {/* 미확인 건수를 누르면 실시간 검수(S-03)의 미확인 목록으로 간다. */}
      <Link
        to="/live"
        state={unconfirmedListState}
        onClick={openUnconfirmedList}
        className="unconfirmed-badge"
        aria-label={unconfirmed === undefined ? undefined : `미확인 ${unconfirmed}건`}
        data-testid="topbar-unconfirmed"
      >
        {unconfirmed === undefined ? '미확인 확인 중' : <>미확인 <b>{unconfirmed}</b>건</>}
      </Link>
    </>
  );
}

export function AppLayout() {
  const pharmacy = useSession()?.pharmacy;

  return (
    <div className="app-shell">
      <RealtimeSync />
      <a className="skip-link" href="#main-content">본문으로 이동</a>
      <header className="topbar">
        <div className="topbar-main">
          <div className="topbar-brand">
            <strong className="brand" translate="no">AMPI</strong>
            <strong className="brand mobile-brand" translate="no">AMPI</strong>
            <span className="product-name">약포장 검수</span>
          </div>
          <div className="topbar-right">
            <span className="pharmacy" data-testid="topbar-pharmacy">{pharmacy?.name}</span>
            <LiveStatus />
            <UserMenu />
          </div>
        </div>
        <nav className="topnav" aria-label="주 메뉴">
          {navigation.map(item => {
            const Icon = tabIcons[item.path];
            return (
              <NavLink key={item.path} to={item.path}>
                <Icon className="tab-icon" aria-hidden="true" />
                {item.label}
              </NavLink>
            );
          })}
        </nav>
      </header>
      {serverMode ? <FeedConnectionBanner /> : <ConnectionBanner />}
      <AlertPopup />
      <ExitHeldDialog />
      <main id="main-content" className="main-content" tabIndex={-1}>
        <DemoNotice />
        <DeviceStatusBanners />
        <FlashNotice />
        <Outlet />
        {import.meta.env.DEV && !serverMode && <DevMockPanel />}
      </main>
    </div>
  );
}
