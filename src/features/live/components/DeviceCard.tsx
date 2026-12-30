import { StatusTag } from '../../../components/ui/StatusTag';
import { formatRecent } from '../../../utils/formatDate';
import { componentLabels, componentStatusLabels } from '../../inspections/constants';
import { componentOrder, deviceStatusTag, disconnectedText, sessionNote } from '../../inspections/deviceStatus';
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
  const note = !offline && !connecting && session.status !== 'inspecting' ? sessionNote(session) : null;
  const pattern = session.status === 'pattern-missing' ? '미설정' : device.pattern;
  // 서버가 주지 않는 값(조제 모드·세션 번호)은 빈칸이나 가상 값 대신 적지 않는다.
  const facts = [pattern && `기준 패턴 ${pattern}`, session.sessionNo && `세션 ${session.sessionNo}`, countText].filter(Boolean).join(' · ');

  return (
    <button type="button" className={`device-card ${selected ? 'selected' : ''} ${offline ? 'offline' : ''}`} aria-pressed={selected} onClick={onSelect} data-testid={`device-card-${device.id}`}>
      <span className="device-card-title">
        <strong>{device.name}</strong>{device.mode && ` · ${device.mode}`}
      </span>
      <StatusTag tone={status.tone}>{status.label}</StatusTag>
      <span className="component-row" data-testid={`components-${device.id}`}>
        {componentOrder.map(key => (
          <span key={key} className={`component-chip ${device.components[key]}`}>
            {componentLabels[key]} <b>{componentStatusLabels[device.components[key]]}</b>
          </span>
        ))}
      </span>
      <small>{facts}</small>
      {offline && (
        <span className="device-alert">
          {device.name} 검수가 중단됐습니다 · {device.offlineSince ? formatRecent(device.offlineSince) : '—'} {disconnectedText(device)}
          {latest && <> · 마지막 성공 {latest.sequenceNo} ({formatRecent(latest.capturedAt)})</>}
        </span>
      )}
      {connecting && <span className="device-note">장비와 연결하는 중입니다 · 연결되기 전까지 검수 결과가 들어오지 않습니다</span>}
      {note && <span className={`device-note ${session.status}`}>{note}</span>}
    </button>
  );
}
