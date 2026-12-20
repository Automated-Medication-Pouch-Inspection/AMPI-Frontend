import { Alert, Button, Result } from 'antd';
import { useCallback } from 'react';
import { Link, useParams } from 'react-router-dom';
import { StatusTag } from '../../../components/ui/StatusTag';
import { useApiData } from '../../../hooks/useApiData';
import { usePageTitle } from '../../../hooks/usePageTitle';
import { formatDate, formatDay, formatTime } from '../../../utils/formatDate';
import { componentLabels, componentStatusLabels, sessionStatusLabels } from '../../inspections/constants';
import { componentOrder, deviceStatusTag, maskingView } from '../../inspections/deviceStatus';
import type { Device } from '../../inspections/types';
import { findDevice, selectDeviceTimeline, useInspectionStore } from '../../inspections/useInspectionStore';
import { fetchDevice } from '../api';
import { MaskingAlert } from '../components/MaskingAlert';
import { availabilityText, componentHelp, componentTones, lastCapture, loadFailureMessage } from '../deviceRules';

// S-06 장비 상세(V1-201 상세 진입, V1-202~207). 상태는 실시간 저장소, 버전·마지막 촬영은 장비 정보 API에서 받는다.
export function DeviceDetailPage() {
  const { id = '' } = useParams();
  const device = findDevice(useInspectionStore().devices, id);
  if (!device) return <DeviceNotFound />;
  // 다른 장비로 옮기면 처음부터 다시 불러온다.
  return <DeviceDetail key={device.id} device={device} />;
}

function DeviceNotFound() {
  usePageTitle('장비를 찾을 수 없음');
  return (
    <Result
      status="404"
      title={<h1 className="result-title">장비를 찾을 수 없습니다</h1>}
      subTitle="이 약국에 등록되지 않았거나 주소가 잘못됐습니다."
      extra={<Link className="button-link primary" to="/devices">장비 목록으로</Link>}
    />
  );
}

function DeviceDetail({ device }: { device: Device }) {
  usePageTitle(`${device.name} 장비 상태`);
  const { inspections } = useInspectionStore();
  const load = useCallback(() => fetchDevice(device.id), [device.id]);
  const { state, reload } = useApiData(load);
  // 실시간 상태에는 남아 있지만 서버에는 없는 장비(약국에서 빠진 장비 등)는 찾을 수 없음으로 안내한다.
  if (state.status === 'error' && state.kind === 'not-found') return <DeviceNotFound />;
  const info = state.status === 'ready' ? state.data : undefined;
  const timeline = selectDeviceTimeline(inspections, device.id);
  const last = lastCapture(info, timeline);
  const status = deviceStatusTag(device);
  const masking = maskingView(device.maskingStatus);
  const offline = device.connection === 'offline';
  const pending = state.status === 'loading' ? '불러오는 중…' : '—';

  return (
    <div className="screen-stack">
      <Link className="back-link" to="/devices"><span aria-hidden="true">←&nbsp;</span>장비 목록</Link>
      <div>
        <div className="device-detail-heading">
          <h1 className="device-detail-title">{device.name} <span className="muted">· {device.mode}</span></h1>
          <StatusTag tone={status.tone}>{status.label}</StatusTag>
        </div>
        <p className={offline ? 'availability danger' : 'availability'} data-testid="device-availability">{availabilityText(device)}</p>
      </div>

      <MaskingAlert devices={[device]} />

      {state.status === 'error' && (
        <Alert
          type="warning"
          showIcon
          message="버전·마지막 촬영 정보를 불러오지 못했습니다"
          description={loadFailureMessage(state.kind)}
          action={<Button onClick={reload}>다시 시도</Button>}
          data-testid="device-info-error"
        />
      )}

      <div className="device-detail-grid">
        <section className="panel" aria-labelledby="components-title">
          <h2 id="components-title" className="panel-title">구성 요소 상태</h2>
          <p className="muted small">하나라도 끊기면 이 장비는 검수할 수 없습니다.</p>
          <ul className="component-list" data-testid="component-list">
            {componentOrder.map(component => {
              const value = device.components[component];
              return (
                <li key={component} data-testid={`component-${component}`}>
                  <span className="component-name">{componentLabels[component]}</span>
                  <StatusTag tone={componentTones[value]}>{componentStatusLabels[value]}</StatusTag>
                  <span className="muted small component-help">{componentHelp(component, value)}</span>
                </li>
              );
            })}
          </ul>
        </section>

        <section className="panel" aria-labelledby="operation-title">
          <h2 id="operation-title" className="panel-title">작동 정보</h2>
          <dl className="info-list">
            <dt>마지막 촬영</dt>
            <dd className="num" data-testid="detail-last-capture">
              {last ? <>{formatDate(last.at)}{last.sequenceNo && ` · ${last.sequenceNo}`}</> : <span className="muted">{state.status === 'ready' ? '촬영 기록 없음' : pending}</span>}
            </dd>
            <dt>검수 세션</dt>
            <dd>
              {device.session.sessionNo} · {device.connection === 'online'
                ? `${sessionStatusLabels[device.session.status]} · ${formatTime(device.session.since)}부터`
                : '장비가 연결되지 않아 검수가 멈춰 있습니다'}
            </dd>
            <dt>기준 패턴</dt>
            <dd>{device.session.status === 'pattern-missing' ? '미설정' : device.pattern}</dd>
            <dt>오늘 검수</dt>
            <dd className="num">{timeline.length}포 · <Link to={`/history?device=${encodeURIComponent(device.id)}`}>오늘 검수 이력 보기</Link></dd>
          </dl>
        </section>

        <section className="panel" aria-labelledby="version-title">
          <h2 id="version-title" className="panel-title">소프트웨어·모델 버전</h2>
          <dl className="info-list" data-testid="version-list">
            <dt>소프트웨어</dt>
            <dd translate="no">{info?.softwareVersion ?? pending}</dd>
            <dt>AI 모델</dt>
            <dd translate="no">{info?.modelVersion ?? pending}</dd>
            <dt>등록일</dt>
            <dd className="num">{info ? formatDay(info.registeredAt) : pending}</dd>
          </dl>
        </section>

        <section className="panel" aria-labelledby="masking-title">
          <h2 id="masking-title" className="panel-title">개인정보 마스킹</h2>
          <p className="masking-row" data-testid="detail-masking">
            <StatusTag tone={masking.tone}>{masking.label}</StatusTag>
            <span>
              {device.maskingStatus === 'ok'
                ? '처방전·환자 정보를 가린 이미지만 표시합니다.'
                : '이 장비의 약포지 이미지는 표시하지 않습니다. 판정 화면에는 차단 안내만 보입니다.'}
            </span>
          </p>
        </section>
      </div>
    </div>
  );
}
