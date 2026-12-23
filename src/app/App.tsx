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
import { NotFoundPage } from './NotFoundPage';
import { ScreenStart } from './ScreenStart';

// 로그인 전 화면(S-01·S-01R) → 로그인 필요(S-02) → 약국 선택 필요(업무 화면) 순서로 감싼다.
export function App() {
  return (
    <>
      <ScreenStart />
      <Routes>
        <Route element={<AuthLayout />}>
          <Route path="login" element={<LoginPage />} />
          <Route path="password-reset" element={<PasswordResetRequestPage />} />
          <Route path="password-reset/new" element={<PasswordResetPage />} />
          <Route path="invite" element={<InviteAcceptPage />} />
        </Route>
        <Route element={<RequireAuth />}>
          <Route element={<AuthLayout />}>
            <Route path="select-pharmacy" element={<PharmacySelectPage />} />
          </Route>
          {/* 운영자 콘솔(S-13). 약국 선택이 필요 없다. 운영자인지는 서버가 검사한다(403). */}
          <Route path="admin" element={<AdminLayout />}>
            <Route index element={<AdminPage />} />
            <Route path="devices/:id" element={<AdminDevicePage />} />
            <Route path="*" element={<NotFoundPage home={{ to: '/admin', label: '운영자 콘솔' }} />} />
          </Route>
          <Route element={<RequirePharmacy />}>
            <Route element={<AppLayout />}>
              <Route index element={<Navigate to="/live" replace />} />
              <Route path="live" element={<LiveMonitoringPage />} />
              <Route path="history" element={<HistoryPage />} />
              <Route path="inspections/:id" element={<JudgmentPage />} />
              <Route path="devices" element={<DevicesPage />} />
              <Route path="devices/:id" element={<DeviceDetailPage />} />
              <Route path="stats" element={<StatsPage />} />
              <Route path="accounts" element={<AccountsPage />} />
              <Route path="settings" element={<SettingsLayout />}>
                <Route index element={<Navigate to="/settings/notifications" replace />} />
                <Route path="notifications" element={<NotificationSettingsPage />} />
                <Route path="subscription" element={<SubscriptionPage />} />
              </Route>
              <Route path="*" element={<NotFoundPage />} />
            </Route>
          </Route>
        </Route>
      </Routes>
    </>
  );
}
