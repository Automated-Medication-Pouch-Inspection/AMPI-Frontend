import { StatusTag } from '../../../components/ui/StatusTag';
import { formatTime } from '../../../utils/formatDate';
import { componentLabels, componentStatusLabels, sessionStatusMessages } from '../../inspections/constants';
import { componentOrder, deviceStatusTag, disconnectedText } from '../../inspections/deviceStatus';
import type { Device, Inspection } from '../../inspections/types';

interface Props {
  device: Device;
  latest: Inspection | undefined;
  todayCount: number;
  selected: boolean;
  onSelect: () => void;
}

// 장비 카드(V1-201~203, 303, 309~312). 구성 요소마다 상태를 글자로 함께 적는다(색만으로 구분하지 않음).
// 장비 끊김은 장비 카드와 장비 안내에만 표시하고 브라우저 연결 배너와 섞지 않는다.
export function DeviceCard({ device, latest, todayCount, selected, onSelect }: Props) {
  const offline = device.connection === 'offline';
  const connecting = device.connection === 'connecting';
  const { session } = device;
  const status = deviceStatusTag(device);
  const countText = session.status === 'waiting-capture' ? '촬영 대기' : `오늘 ${todayCount}포 검수`;
  const sessionNote = !offline && !connecting && session.status !== 'inspecting'
    ? `${sessionStatusMessages[session.status]} · ${formatTime(session.since)}부터`
    : null;

  return (
    <button type="button" className={`device-card ${selected ? 'selected' : ''} ${offline ? 'offline' : ''}`} aria-pressed={selected} onClick={onSelect} data-testid={`device-card-${device.id}`}>
      <span className="device-card-title">
        <strong>{device.name}</strong> · {device.mode}
      </span>
      <StatusTag tone={status.tone}>{status.label}</StatusTag>
      <span className="component-row" data-testid={`components-${device.id}`}>
        {componentOrder.map(key => (
          <span key={key} className={`component-chip ${device.components[key]}`}>
            {componentLabels[key]} <b>{componentStatusLabels[device.components[key]]}</b>
          </span>
        ))}
      </span>
      <small>
        기준 패턴 {session.status === 'pattern-missing' ? '미설정' : device.pattern} · 세션 {session.sessionNo} · {countText}
      </small>
      {offline && (
        <span className="device-alert">
          {device.name} 검수가 중단됐습니다 · {device.offlineSince ? formatTime(device.offlineSince) : '—'} {disconnectedText(device)}
          {latest && <> · 마지막 성공 {latest.sequenceNo} ({formatTime(latest.capturedAt)})</>}
        </span>
      )}
      {connecting && <span className="device-note">장비와 연결하는 중입니다 · 연결되기 전까지 검수 결과가 들어오지 않습니다</span>}
      {sessionNote && <span className={`device-note ${session.status}`}>{sessionNote}</span>}
    </button>
  );
}
