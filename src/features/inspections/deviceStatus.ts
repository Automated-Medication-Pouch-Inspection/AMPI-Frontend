import { componentLabels, componentStatusLabels } from './constants';
import type { Device, DeviceComponent } from './types';

export type Tone = 'ok' | 'info' | 'warn' | 'danger';

const componentOrder: DeviceComponent[] = ['camera', 'edge', 'server'];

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
