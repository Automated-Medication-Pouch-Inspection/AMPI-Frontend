import { Navigate, Route, Routes } from 'react-router-dom';
import { AppLayout } from '../components/layout/AppLayout';
import { AuthLayout } from '../features/auth/components/AuthLayout';
import { RequireAuth, RequirePharmacy } from '../features/auth/components/RouteGuards';
import { LoginPage } from '../features/auth/pages/LoginPage';
import { PasswordResetPage } from '../features/auth/pages/PasswordResetPage';
import { PasswordResetRequestPage } from '../features/auth/pages/PasswordResetRequestPage';
import { PharmacySelectPage } from '../features/auth/pages/PharmacySelectPage';
import { LiveMonitoringPage } from '../features/live/pages/LiveMonitoringPage';
import { JudgmentPage } from '../features/judgment/pages/JudgmentPage';
import { HistoryPage } from '../features/history/pages/HistoryPage';
import { AccountsPage } from '../features/accounts/pages/AccountsPage';
import { InviteAcceptPage } from '../features/accounts/pages/InviteAcceptPage';
import { DevicesPage } from '../features/devices/pages/DevicesPage';
import { DeviceDetailPage } from '../features/devices/pages/DeviceDetailPage';
import { SettingsLayout } from '../features/settings/components/SettingsLayout';
import { NotificationSettingsPage } from '../features/settings/pages/NotificationSettingsPage';
import { SubscriptionPage } from '../features/settings/pages/SubscriptionPage';
import { AdminLayout } from '../features/admin/components/AdminLayout';
import { AdminDevicePage } from '../features/admin/pages/AdminDevicePage';
import { AdminPage } from '../features/admin/pages/AdminPage';
import { StatsPage } from '../features/stats/pages/StatsPage';
import { serverMode } from '../lib/api/mode';
import { NotFoundPage } from './NotFoundPage';
import { PendingAuthPage, PendingPage } from './PendingPage';
import { ScreenStart } from './ScreenStart';

/** 가상 데이터 모드의 화면. */
const mockAuthScreens = (
  <>
    <Route path="password-reset" element={<PasswordResetRequestPage />} />
    <Route path="password-reset/new" element={<PasswordResetPage />} />
    <Route path="invite" element={<InviteAcceptPage />} />
  </>
);
const mockScreens = (
  <>
    <Route path="live" element={<LiveMonitoringPage />} />
    <Route path="history" element={<HistoryPage />} />
    <Route path="inspections/:id" element={<JudgmentPage />} />
    <Route path="devices" element={<DevicesPage />} />
    <Route path="devices/:id" element={<DeviceDetailPage />} />
    <Route path="stats" element={<StatsPage />} />
    <Route path="accounts" element={<AccountsPage />} />
  </>
);

/** 서버 모드의 화면. 서버에 연결할 때마다 PendingPage를 실제 화면으로 바꾼다. */
const serverAuthScreens = (
  <>
    <Route path="password-reset/*" element={<PendingAuthPage title="비밀번호 재설정" />} />
    <Route path="invite" element={<PendingAuthPage title="초대 수락" />} />
  </>
);
const serverScreens = (
  <>
    <Route path="live" element={<PendingPage title="실시간 검수" reason="not-connected" />} />
    <Route path="history" element={<PendingPage title="검수 이력" reason="not-connected" />} />
    <Route path="inspections/:id" element={<PendingPage title="약포지 판정" reason="not-connected" />} />
    <Route path="devices/*" element={<PendingPage title="장비 상태" reason="not-connected" />} />
    <Route path="stats" element={<PendingPage title="통계" reason="preparing" />} />
    <Route path="accounts" element={<PendingPage title="계정 관리" reason="preparing" />} />
    <Route path="admin/*" element={<PendingPage title="운영자 콘솔" reason="preparing" />} />
  </>
);

// 로그인 전 화면(S-01·S-01R) → 로그인 필요(S-02) → 약국 선택 필요(업무 화면) 순서로 감싼다.
export function App() {
  return (
    <>
      <ScreenStart />
      <Routes>
        <Route element={<AuthLayout />}>
          <Route path="login" element={<LoginPage />} />
          {serverMode ? serverAuthScreens : mockAuthScreens}
        </Route>
        <Route element={<RequireAuth />}>
          <Route element={<AuthLayout />}>
            <Route path="select-pharmacy" element={<PharmacySelectPage />} />
          </Route>
          {/* 운영자 콘솔(S-13). 약국 선택이 필요 없다. 운영자인지는 서버가 검사한다(403). */}
          {!serverMode && (
            <Route path="admin" element={<AdminLayout />}>
              <Route index element={<AdminPage />} />
              <Route path="devices/:id" element={<AdminDevicePage />} />
              <Route path="*" element={<NotFoundPage home={{ to: '/admin', label: '운영자 콘솔' }} />} />
            </Route>
          )}
          <Route element={<RequirePharmacy />}>
            <Route element={<AppLayout />}>
              <Route index element={<Navigate to="/live" replace />} />
              {serverMode ? serverScreens : mockScreens}
              <Route path="settings" element={<SettingsLayout />}>
                <Route index element={<Navigate to="/settings/notifications" replace />} />
                <Route path="notifications" element={<NotificationSettingsPage />} />
                <Route path="subscription" element={serverMode ? <PendingPage title="구독 및 라이선스" reason="preparing" /> : <SubscriptionPage />} />
              </Route>
              <Route path="*" element={<NotFoundPage />} />
            </Route>
          </Route>
        </Route>
      </Routes>
    </>
  );
}
