import type { StatusTone } from '../../components/ui/StatusTag';
import { formatRecent } from '../../utils/formatDate';
import { componentLabels, componentStatusLabels, sessionStatusLabels, sessionStatusMessages } from './constants';
import type { Device, DeviceComponent, DeviceSession, MaskingStatus, SessionStatus } from './types';

export type Tone = 'ok' | 'info' | 'warn' | 'danger';

export const componentOrder: DeviceComponent[] = ['camera', 'edge', 'server'];

const sessionTones: Record<SessionStatus, StatusTone> = {
  inspecting: 'ok',
  'waiting-capture': 'info',
  'pattern-missing': 'caution',
  unreadable: 'warn',
  paused: 'neutral',
  idle: 'info',
};

/**
 * 장비 한 대의 검수 상태 표시. 끊김(검수 불가, V1-203) > 연결 대기 > 세션 상태 순서.
 * S-03 장비 카드와 S-06 장비 상태가 같은 기준을 쓴다.
 */
export function deviceStatusTag(device: Device): { tone: StatusTone; label: string } {
  if (device.connection === 'offline') return { tone: 'danger', label: '검수 중단' };
  if (device.connection === 'connecting') return { tone: 'neutral', label: '연결 대기' };
  return { tone: sessionTones[device.session.status], label: sessionStatusLabels[device.session.status] };
}

/** 세션 상태 설명과 시작 시각. 예: "첫 약포지를 기다리고 있습니다 · 14:32:02부터" */
export function sessionNote(session: DeviceSession) {
  return `${sessionStatusMessages[session.status]}${sinceText(session)}`;
}

/** 세션 상태가 시작된 시각. 모르면 적지 않는다. */
export function sinceText(session: DeviceSession) {
  return session.since ? ` · ${formatRecent(session.since)}부터` : '';
}

/** 장비 마스킹 표시(V1-207·803). S-06과 S-10이 같은 기준을 쓴다. 알 수 없음도 차단으로 본다(fail closed, 계획 §3-3). */
export function maskingView(status: MaskingStatus): { tone: StatusTone; label: string } {
  if (status === 'ok') return { tone: 'ok', label: '작동' };
  if (status === 'failed') return { tone: 'danger', label: '미작동' };
  return { tone: 'danger', label: '확인 불가' };
}

/** 장비에서 상태가 정상이 아닌 구성 요소 설명. 예: "서버 통신 끊김" */
export function abnormalParts(device: Device) {
  return componentOrder
    .filter(key => device.components[key] !== 'ok')
    .map(key => ({ key, status: device.components[key], text: `${componentLabels[key]} ${componentStatusLabels[device.components[key]]}` }));
}

export function disconnectedText(device: Device) {
  const parts = componentOrder.filter(key => device.components[key] === 'disconnected').map(key => componentLabels[key]);
  return parts.length ? `${parts.join('·')} 연결 끊김` : '연결 끊김';
}

/**
 * 상단바 장비 요약(V1-602). Figma 기본 문구 "장비 2/2 연결 · 카메라 켜짐"을 따르고, 문제가 있으면 가장 심한 것을 적는다.
 * 끊김(검수 중단) > 연결 대기 > 주의 > 세션 이상 순서.
 */
export function summarizeDevices(devices: Device[]): { text: string; tone: Tone } {
  if (!devices.length) return { text: '등록된 장비 없음', tone: 'info' };
  const online = devices.filter(device => device.connection === 'online').length;
  const head = `장비 ${online}/${devices.length} 연결`;
  const offline = devices.filter(device => device.connection === 'offline');
  if (offline.length) return { text: `${head} · ${offline.map(device => device.name).join('·')} 검수 중단`, tone: 'danger' };
  const connecting = devices.filter(device => device.connection === 'connecting');
  if (connecting.length) return { text: `${head} · ${connecting.map(device => device.name).join('·')} 연결 대기`, tone: 'warn' };
  const warnings = devices.flatMap(device => abnormalParts(device).map(part => `${device.name} ${part.text}`));
  if (warnings.length) return { text: `${head} · ${warnings.join(', ')}`, tone: 'warn' };
  const notInspecting = devices.filter(device => device.session.status === 'paused' || device.session.status === 'unreadable' || device.session.status === 'pattern-missing');
  if (notInspecting.length) return { text: `${head} · ${notInspecting.map(device => device.name).join('·')} 확인 필요`, tone: 'warn' };
  return { text: `${head} · 카메라 켜짐`, tone: 'ok' };
}
