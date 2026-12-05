import type { StatusTone } from '../../components/ui/StatusTag';
import type { ApiErrorKind } from '../../lib/api/client';
import { formatTime } from '../../utils/formatDate';
import { componentLabels, sessionStatusMessages } from '../inspections/constants';
import { disconnectedText } from '../inspections/deviceStatus';
import type { ComponentStatus, Device, DeviceComponent, Inspection, MaskingStatus } from '../inspections/types';
import type { DeviceInfo } from './types';

// S-06 장비 상태의 문구·표시 기준. 문구를 바꿀 때는 이 파일만 고친다.

export const componentTones: Record<ComponentStatus, StatusTone> = {
  ok: 'ok',
  warning: 'warn',
  disconnected: 'danger',
  waiting: 'neutral',
};

/** 구성 요소 상태 설명(V1-202~204). 원인 진단은 장비·서버가 알려 줄 때까지 일반 문구로 둔다(회의 안건 33). */
export function componentHelp(component: DeviceComponent, status: ComponentStatus) {
  const name = componentLabels[component];
  switch (status) {
    case 'ok': return '정상 작동 중입니다.';
    case 'warning': return '작동하지만 확인이 필요합니다. 검수는 계속됩니다.';
    case 'disconnected': return `${name} 연결이 끊겨 이 장비는 검수할 수 없습니다.`;
    case 'waiting': return `${name} 연결을 기다리고 있습니다. 연결되기 전까지 검수 결과가 들어오지 않습니다.`;
  }
}

/** 장비 한 대의 검수 가능 여부 설명. 하나라도 끊기면 검수할 수 없다(V1-203). */
export function availabilityText(device: Device): string {
  if (device.connection === 'offline') {
    const since = device.offlineSince ? ` · ${formatTime(device.offlineSince)}부터` : '';
    // 상태 태그는 S-03과 같은 "검수 중단"이고, 이 문구는 원인과 결과(검수할 수 없음)를 설명한다.
    return `${disconnectedText(device)}${since} · 이 장비는 검수할 수 없습니다`;
  }
  if (device.connection === 'connecting') return '연결 대기 · 연결되기 전까지 검수 결과가 들어오지 않습니다';
  if (device.session.status === 'inspecting') return '검수 가능 · 카메라 켜짐 · 연속 판독';
  return `검수 가능 · ${sessionStatusMessages[device.session.status]}`;
}

/** 장비 마스킹 표시(V1-207). 알 수 없음도 차단으로 본다(fail closed, 계획 §3-3). */
export function maskingView(status: MaskingStatus): { tone: StatusTone; label: string } {
  if (status === 'ok') return { tone: 'ok', label: '작동' };
  if (status === 'failed') return { tone: 'danger', label: '미작동' };
  return { tone: 'danger', label: '확인 불가' };
}

export function maskingWarning(device: Device) {
  return device.maskingStatus === 'failed'
    ? `${device.name} 개인정보 마스킹이 작동하지 않습니다. 이 장비의 약포지 이미지는 표시하지 않습니다.`
    : `${device.name} 개인정보 마스킹 작동 여부를 확인할 수 없습니다. 이 장비의 약포지 이미지는 표시하지 않습니다.`;
}

/**
 * 마지막 촬영(V1-205). 서버가 준 시각과 화면을 연 뒤 실시간으로 들어온 촬영 중 더 최근 것을 쓴다.
 * 오늘 촬영 목록(timeline)은 오래된 것 → 최신 순서다.
 */
export function lastCapture(info: DeviceInfo | undefined, timeline: Inspection[]): { at: string; sequenceNo: string | null } | null {
  const latest = timeline[timeline.length - 1];
  const serverAt = info?.lastCapturedAt ?? null;
  // 시각 형식(Z / +09:00)이 달라도 맞게 비교하도록 숫자로 바꿔 비교한다.
  if (latest && (!serverAt || Date.parse(latest.capturedAt) >= Date.parse(serverAt))) return { at: latest.capturedAt, sequenceNo: latest.sequenceNo };
  return serverAt ? { at: serverAt, sequenceNo: null } : null;
}

export function loadFailureMessage(kind: ApiErrorKind) {
  if (kind === 'network') return '네트워크 연결을 확인한 뒤 다시 시도하세요.';
  if (kind === 'forbidden') return '이 약국의 장비 정보를 볼 권한이 없습니다.';
  return '잠시 후 다시 시도하세요. 장비 연결 상태는 실시간으로 계속 표시됩니다.';
}
