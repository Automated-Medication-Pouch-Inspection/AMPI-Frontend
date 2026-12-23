import { Alert, Button, Grid, Table } from 'antd';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { StatusTag } from '../../../components/ui/StatusTag';
import { useApiData } from '../../../hooks/useApiData';
import { usePageTitle } from '../../../hooks/usePageTitle';
import { formatTime } from '../../../utils/formatDate';
import { useSession } from '../../auth/sessionStore';
import { componentLabels, componentStatusLabels } from '../../inspections/constants';
import { componentOrder, deviceStatusTag, maskingView } from '../../inspections/deviceStatus';
import type { Device } from '../../inspections/types';
import { selectDeviceTimeline, useInspectionStore } from '../../inspections/useInspectionStore';
import { fetchDevices } from '../api';
import { MaskingAlert } from '../components/MaskingAlert';
import { availabilityText, componentTones, lastCapture, loadFailureMessage } from '../deviceRules';

// S-06 장비 목록(V1-201~207). 연결·구성 요소·세션·마스킹 상태는 실시간 저장소에서, 버전·마지막 촬영은 장비 정보 API에서 받는다.
// 장비 정보 요청이 실패해도 상태 표시는 계속한다.
export function DevicesPage() {
  usePageTitle('장비 상태');
  const pharmacyName = useSession()?.pharmacy?.name;
  const { devices, inspections } = useInspectionStore();
  const { state, reload } = useApiData(fetchDevices);
  const infoOf = (id: string) => state.status === 'ready' ? state.data.find(info => info.id === id) : undefined;
  const count = (connection: Device['connection']) => devices.filter(device => device.connection === connection).length;

  const pendingText = state.status === 'loading' ? '불러오는 중…' : '—';

  const mobile = Grid.useBreakpoint().xl === false;
  const fields: { key: string; title: string; value: (device: Device) => ReactNode }[] = [
    {
      title: '장비',
      key: 'name',
      value: device => (
        <span className="device-name-cell">
          <Link to={`/devices/${device.id}`} data-testid={`device-link-${device.id}`}>{device.name}</Link>
          <span className="muted small">{device.mode}</span>
        </span>
      ),
    },
    {
      title: '검수 상태',
      key: 'status',
      value: device => {
        const status = deviceStatusTag(device);
        return (
          <span className="status-cell" data-testid={`device-status-${device.id}`}>
            <StatusTag tone={status.tone}>{status.label}</StatusTag>
            <span className="muted small">{availabilityText(device)}</span>
          </span>
        );
      },
    },
    ...componentOrder.map(component => ({
      title: componentLabels[component],
      key: component,
      value: (device: Device) => (
        <StatusTag tone={componentTones[device.components[component]]}>{componentStatusLabels[device.components[component]]}</StatusTag>
      ),
    })),
    {
      title: '개인정보 마스킹',
      key: 'masking',
      value: device => {
        const view = maskingView(device.maskingStatus);
        return <StatusTag tone={view.tone}>{view.label}</StatusTag>;
      },
    },
    {
      title: '마지막 촬영',
      key: 'lastCapture',
      value: device => {
        const last = lastCapture(infoOf(device.id), selectDeviceTimeline(inspections, device.id));
        if (!last) return <span className="muted">{state.status === 'ready' ? '촬영 기록 없음' : pendingText}</span>;
        return <span className="num" data-testid={`device-last-${device.id}`}>{formatTime(last.at)}{last.sequenceNo && <span className="muted small"> · {last.sequenceNo}</span>}</span>;
      },
    },
    {
      title: '버전',
      key: 'version',
      value: device => {
        const info = infoOf(device.id);
        if (!info) return <span className="muted">{pendingText}</span>;
        return (
          <span className="version-cell">
            <span>소프트웨어 <span translate="no">{info.softwareVersion}</span></span>
            <span className="muted small">AI 모델 <span translate="no">{info.modelVersion}</span></span>
          </span>
        );
      },
    },
  ];

  return (
    <div className="screen-stack">
      <div className="screen-heading">
        <div>
          <h1>장비 상태</h1>
          <p className="muted">{pharmacyName}에 등록된 장비입니다. 상태는 장비에서 알려 오는 대로 바로 바뀝니다.</p>
        </div>
        <div className="heading-action">
          {/* 장비 등록 방식(Edge PC 연결·등록 코드·권한)이 정해지지 않아 버튼만 둔다(회의 안건 34). */}
          <Button size="large" disabled aria-describedby="add-device-note">장비 추가</Button>
          <span id="add-device-note" className="muted small">장비 등록은 장비 연동 후 제공</span>
        </div>
      </div>

      <MaskingAlert devices={devices} />

      <section className="panel" aria-labelledby="device-list-title" aria-busy={state.status === 'loading'}>
        <div className="panel-heading">
          <h2 id="device-list-title">장비 목록</h2>
          <p className="muted num" data-testid="device-list-summary">
            전체 {devices.length}대 · 연결 {count('online')} · 검수 중단 {count('offline')} · 연결 대기 {count('connecting')}
          </p>
        </div>
        {state.status === 'error' && (
          <Alert
            className="panel-alert"
            type="warning"
            showIcon
            message="버전·마지막 촬영 정보를 불러오지 못했습니다"
            description={loadFailureMessage(state.kind)}
            action={<Button onClick={reload}>다시 시도</Button>}
            data-testid="device-info-error"
          />
        )}
        {mobile ? (
          <ul className="device-list-mobile">
            {devices.map(device => (
              <li key={device.id}>
                <dl>
                  {fields.map(field => (
                    <div key={field.key}>
                      <dt>{field.title}</dt>
                      <dd>{field.value(device)}</dd>
                    </div>
                  ))}
                </dl>
              </li>
            ))}
            {!devices.length && <li>등록된 장비가 없습니다.</li>}
          </ul>
        ) : (
          <Table<Device>
            className="devices-table"
            rowKey="id"
            dataSource={devices}
            pagination={false}
            locale={{ emptyText: '등록된 장비가 없습니다.' }}
            rowClassName={device => device.connection === 'offline' ? 'row-offline' : ''}
            columns={fields.map(({ key, title, value }) => ({
              key, title, render: (_, device) => value(device),
            }))}
          />
        )}
      </section>
    </div>
  );
}
