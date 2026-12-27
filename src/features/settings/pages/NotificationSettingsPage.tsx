import { Alert, Button } from 'antd';
import { Link } from 'react-router-dom';
import { StatusTag } from '../../../components/ui/StatusTag';
import { useApiData } from '../../../hooks/useApiData';
import { usePageTitle } from '../../../hooks/usePageTitle';
import { serverMode } from '../../../lib/api/mode';
import { previewAlertSound, setAlertPopup, setAlertSound, useAlerts } from '../../alerts/alertStore';
import { maskingView } from '../../inspections/deviceStatus';
import { useDevices } from '../../inspections/useInspectionStore';
import { fetchPrivacyPolicy } from '../api';
import { SettingSwitch } from '../components/SettingSwitch';
import { loadFailureMessage, maskingSummary, popupOffWarning } from '../settingsRules';

// S-10 알림 및 개인정보(V1-801~803). 모든 약사가 볼 수 있다(D-013).
// 알림 방식은 누르면 바로 적용하고 이 브라우저에 저장한다. 상단바 알림음 스위치와 같은 값이다(회의 안건 38).
export function NotificationSettingsPage() {
  usePageTitle('알림 및 개인정보');
  const { soundOn, popupOn } = useAlerts();

  return (
    <>
      <div className="screen-heading"><h1>알림 및 개인정보</h1></div>
      <div className="settings-grid">
        <section className="panel" aria-labelledby="alert-settings-title">
          <h2 id="alert-settings-title" className="panel-title">이상 알림</h2>
          <p className="muted small">AI가 이상 가능성이나 판독 불가를 발견하면 알려 드립니다. 바꾸면 바로 적용되고, 이 브라우저에만 저장됩니다.</p>
          <SettingSwitch label="알림음" help="이상 약포지가 촬영되면 소리로 알려 드립니다." checked={soundOn} onChange={setAlertSound} />
          <SettingSwitch label="팝업 알림" help="어느 화면에서든 이상 약포지를 팝업으로 보여 드립니다." checked={popupOn} onChange={setAlertPopup} />
          <div className="setting-preview">
            <Button onClick={previewAlertSound}>알림음 들어보기</Button>
          </div>
          {/* 팝업을 끄면 곧바로 읽어 주도록 안내 영역은 항상 둔다. */}
          <div role="status" data-testid="alert-settings-note">
            {popupOn
              ? <p className="notice-inline">소리를 꺼도 팝업은 표시됩니다. 판정하지 않은 약포지는 미확인 목록에 계속 남습니다.</p>
              : <p className="notice-inline warning">{popupOffWarning(soundOn)}</p>}
          </div>
        </section>

        {serverMode ? (
          <>
            <PendingSection id="retention-title" title="이미지 보관 기간" text="준비 중입니다. 서버에 이 기능이 생기면 보여 드립니다." />
            <PendingSection id="masking-settings-title" title="개인정보 마스킹" text="아직 서버에 연결하지 않아 장비의 마스킹 상태를 확인할 수 없습니다." />
          </>
        ) : (
          <>
            <RetentionSection />
            <MaskingSection />
          </>
        )}
      </div>
    </>
  );
}

/** 서버 모드에서 아직 값을 받을 수 없는 항목. 가상 값을 보여 주지 않는다. */
function PendingSection({ id, title, text }: { id: string; title: string; text: string }) {
  return (
    <section className="panel" aria-labelledby={id}>
      <h2 id={id} className="panel-title">{title}</h2>
      <p className="notice-inline">{text}</p>
    </section>
  );
}

function RetentionSection() {
  const { state, reload } = useApiData(fetchPrivacyPolicy);
  return (
    <section className="panel" aria-labelledby="retention-title" aria-busy={state.status === 'loading'}>
      <h2 id="retention-title" className="panel-title">이미지 보관 기간</h2>
      {state.status === 'error' ? (
        <Alert
          type="warning"
          showIcon
          message="보관 기간을 불러오지 못했습니다"
          description={loadFailureMessage(state.kind)}
          action={<Button onClick={reload}>다시 시도</Button>}
          data-testid="retention-error"
        />
      ) : (
        <>
          <dl className="info-list">
            <dt>보관 기간</dt>
            <dd className="num" data-testid="retention-value">
              {state.status === 'loading' ? '불러오는 중…' : state.data.imageRetentionDays === null ? '정책 확정 후 제공' : `${state.data.imageRetentionDays}일`}
            </dd>
          </dl>
          <p className="notice-inline">이미지 보관 기간은 이 화면에서 바꿀 수 없습니다.</p>
        </>
      )}
    </section>
  );
}

function MaskingSection() {
  const devices = useDevices();
  const masking = maskingSummary(devices);
  return (
    <section className="panel" aria-labelledby="masking-settings-title">
      <h2 id="masking-settings-title" className="panel-title">개인정보 마스킹</h2>
      {/* 상태가 바뀌면 읽어 준다. 장비별 값은 실시간 이벤트(masking.status)에서 온다. */}
      <div role="status" data-testid="masking-summary"><StatusTag tone={masking.tone}>{masking.label}</StatusTag></div>
      {devices.length > 0 && (
        <ul className="masking-list">
          {devices.map(device => {
            const view = maskingView(device.maskingStatus);
            return (
              <li key={device.id} data-testid={`masking-${device.id}`}>
                <Link to={`/devices/${device.id}`}>{device.name}</Link>
                <StatusTag tone={view.tone}>{view.label}</StatusTag>
              </li>
            );
          })}
        </ul>
      )}
      <p className="muted small">마스킹이 작동하지 않거나 확인할 수 없으면 그 장비의 약포지 이미지를 표시하지 않습니다.</p>
    </section>
  );
}
