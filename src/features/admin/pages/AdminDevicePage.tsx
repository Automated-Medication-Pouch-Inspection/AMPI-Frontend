import { Button, Result } from 'antd';
import { Link, useLocation, useParams } from 'react-router-dom';
import { StatusTag } from '../../../components/ui/StatusTag';
import { usePageTitle } from '../../../hooks/usePageTitle';
import { componentTones } from '../../devices/deviceRules';
import { componentLabels, componentStatusLabels } from '../../inspections/constants';
import { componentOrder, maskingView } from '../../inspections/deviceStatus';
import { checkReason, deviceTag, fullName } from '../adminRules';
import type { AdminDevice } from '../types';
import { useAdminOverview } from '../useAdminOverview';

/** 목록에서 들어왔으면 그때의 조건으로 돌아간다. */
function useBackPath() {
  const { state } = useLocation() as { state: { search?: unknown } | null };
  return typeof state?.search === 'string' && state.search ? `/admin?${state.search}` : '/admin';
}

// S-13 세부 ① 원격 점검(V1-902). 조작 명령이 정해지지 않아 지금은 상태만 보여 준다(회의 안건 48).
export function AdminDevicePage() {
  const { id = '' } = useParams();
  const { devices, generatedAt } = useAdminOverview();
  const device = devices.find(item => item.id === id);
  return device ? <AdminDevice device={device} generatedAt={generatedAt} /> : <DeviceNotFound />;
}

function DeviceNotFound() {
  usePageTitle('장비를 찾을 수 없음');
  return (
    <Result
      status="404"
      title={<h1 className="result-title">장비를 찾을 수 없습니다</h1>}
      subTitle="등록이 해제됐거나 주소가 잘못됐습니다."
      extra={<Link className="button-link primary" to={useBackPath()}>운영자 콘솔로</Link>}
    />
  );
}

function AdminDevice({ device, generatedAt }: { device: AdminDevice; generatedAt: string }) {
  usePageTitle(`${fullName(device)} 원격 점검`);
  const back = useBackPath();
  const tag = deviceTag(device);
  const masking = maskingView(device.maskingStatus);

  return (
    <div className="screen-stack">
      <Link className="back-link" to={back}><span aria-hidden="true">←&nbsp;</span>운영자 콘솔</Link>
      <div>
        <div className="device-detail-heading">
          <h1 className="device-detail-title">{fullName(device)} 원격 점검</h1>
          <StatusTag tone={tag.tone}>{tag.label}</StatusTag>
        </div>
        <p className={device.connection === 'offline' ? 'availability danger' : 'availability'} data-testid="admin-device-reason">
          {checkReason(device, generatedAt) ?? '모든 구성 요소가 정상입니다.'}
        </p>
      </div>

      <div className="device-detail-grid">
        <section className="panel" aria-labelledby="admin-components-title">
          <h2 id="admin-components-title" className="panel-title">구성 요소 상태</h2>
          <dl className="info-list" data-testid="admin-components">
            {componentOrder.map(component => {
              const value = device.components[component];
              return (
                <div key={component} className="info-row">
                  <dt>{componentLabels[component]}</dt>
                  <dd><StatusTag tone={componentTones[value]}>{componentStatusLabels[value]}</StatusTag></dd>
                </div>
              );
            })}
            <div className="info-row">
              <dt>개인정보 마스킹</dt>
              <dd><StatusTag tone={masking.tone}>{masking.label}</StatusTag></dd>
            </div>
          </dl>
        </section>

        <section className="panel" aria-labelledby="admin-version-title">
          <h2 id="admin-version-title" className="panel-title">현재 버전</h2>
          <dl className="info-list" data-testid="admin-versions">
            <dt>소프트웨어</dt>
            <dd translate="no">{device.softwareVersion}</dd>
            <dt>AI 모델</dt>
            <dd translate="no">{device.modelVersion}</dd>
          </dl>
        </section>
      </div>

      <section className="panel" aria-labelledby="admin-remote-title">
        <h2 id="admin-remote-title" className="panel-title">원격 조작</h2>
        <p id="admin-remote-note" className="muted">조작 항목과 권한이 정해지지 않아 지금은 상태만 확인할 수 있습니다.</p>
        <Button disabled aria-describedby="admin-remote-note">원격 점검 시작</Button>
      </section>
    </div>
  );
}
