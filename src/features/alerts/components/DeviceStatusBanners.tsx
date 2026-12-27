import { Button } from 'antd';
import { formatRecent } from '../../../utils/formatDate';
import { dismissOutage } from '../../inspections/realtime';
import { componentLabels } from '../../inspections/constants';
import { disconnectedText } from '../../inspections/deviceStatus';
import { selectDeviceTimeline, useLiveData } from '../../inspections/useInspectionStore';
import type { DeviceOutage } from '../../inspections/types';

function durationText(outage: DeviceOutage) {
  const minutes = Math.round((Date.parse(outage.endedAt!) - Date.parse(outage.startedAt)) / 60000);
  return minutes < 1 ? '1분 미만' : `${minutes}분`;
}

// 장비 연결 끊김·복구 안내(V1-607·608, Figma E-01). 본문 맨 위에 장비마다 표시한다.
// 브라우저 네트워크 끊김은 ConnectionBanner(화면 맨 위 띠)가 따로 표시한다. 두 안내를 섞지 않는다.
export function DeviceStatusBanners() {
  const { outages, devices, inspections, completeSince } = useLiveData();
  return (
    <div aria-live="assertive" className="device-banner-region" data-testid="device-banners">
      {outages.map(outage => {
        const device = devices.find(item => item.id === outage.deviceId);
        if (!device) return null;
        const ordered = selectDeviceTimeline(inspections, device.id, completeSince).filter(item => item.capturedAt <= outage.startedAt);
        const lastOk = ordered[ordered.length - 1];
        const key = `${outage.deviceId}-${outage.startedAt}`;
        if (!outage.endedAt) {
          return (
            <div key={key} className="device-banner stopped" data-testid={`device-outage-${device.id}`}>
              <strong>{device.name} 검수가 중단됐습니다</strong>
              <span>
                {formatRecent(outage.startedAt)} {disconnectedText(device)} · 이 장비에서 포장되는 약포지는 지금 검수되지 않습니다.
                {lastOk && <> 마지막 성공 {lastOk.sequenceNo} ({formatRecent(lastOk.capturedAt)} 촬영).</>}
                {devices.some(item => item.id !== device.id && item.connection !== 'offline') && ' 다른 장비는 계속 검수합니다.'}
              </span>
            </div>
          );
        }
        return (
          <div key={key} className="device-banner recovered" data-testid={`device-recovered-${device.id}`}>
            <div>
              <strong>{device.name} 연결이 복구됐습니다</strong>
              <span>
                중단 구간 {durationText(outage)} ({formatRecent(outage.startedAt)}~{formatRecent(outage.endedAt)}, {outage.causes.map(cause => componentLabels[cause]).join('·')} 끊김) · 이 구간의 미검수 약포지를 확인하세요.
                {outage.pausedAtRecovery && ' 수동 일시정지 상태는 그대로 유지합니다. 검수를 다시 시작하려면 장비에서 재개하세요.'}
              </span>
            </div>
            <Button onClick={() => dismissOutage(outage.deviceId, outage.startedAt)} aria-label={`${device.name} 복구 안내 닫기`}>안내 닫기</Button>
          </div>
        );
      })}
    </div>
  );
}
