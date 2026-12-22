import type { StatusTone } from '../../components/ui/StatusTag';
import type { ApiErrorKind } from '../../lib/api/client';
import { formatDay, formatTime } from '../../utils/formatDate';
import { componentLabels, componentStatusLabels } from '../inspections/constants';
import { componentOrder } from '../inspections/deviceStatus';
import type { AdminDevice } from './types';

// S-13 운영자 콘솔의 문구·표시 기준. 문구를 바꿀 때는 이 파일만 고친다.

/** 점검 필요 기준(임시값, 회의 안건 54): 구성 요소가 하나라도 정상이 아니거나 마스킹이 작동하지 않는 장비. */
export function needsCheck(device: AdminDevice) {
  return device.maskingStatus !== 'ok' || componentOrder.some(key => device.components[key] !== 'ok');
}

export function deviceTag(device: AdminDevice): { tone: StatusTone; label: string } {
  if (device.connection === 'offline') return { tone: 'danger', label: '검수 중단' };
  if (device.connection === 'connecting') return { tone: 'neutral', label: '연결 대기' };
  return needsCheck(device) ? { tone: 'warn', label: '점검 필요' } : { tone: 'ok', label: '정상' };
}

/** 중단된 시각. 기준 시각과 날이 다르면 날짜도 적는다(며칠째 끊긴 장비가 오늘 끊긴 것처럼 보이지 않게). */
function sinceText(since: string, generatedAt: string) {
  const day = formatDay(since);
  return `${day === formatDay(generatedAt) ? '' : `${day} `}${formatTime(since)}부터 중단`;
}

/** 점검이 필요한 이유. 예: "Edge PC 끊김 · 14:30:00부터 중단" */
export function checkReason(device: AdminDevice, generatedAt: string): string | null {
  const parts = componentOrder
    .filter(key => device.components[key] !== 'ok')
    .map(key => `${componentLabels[key]} ${componentStatusLabels[device.components[key]]}`);
  if (device.maskingStatus !== 'ok') parts.push(device.maskingStatus === 'failed' ? '마스킹 미작동' : '마스킹 확인 불가');
  if (!parts.length) return null;
  return `${parts.join(', ')}${device.offlineSince ? ` · ${sinceText(device.offlineSince, generatedAt)}` : ''}`;
}

/** 장비의 전체 이름. 호기 번호는 약국마다 겹치므로 항상 약국 이름과 함께 쓴다. */
export function fullName(device: AdminDevice) { return `${device.pharmacy.name} ${device.name}`; }

export function summarize(devices: AdminDevice[]) {
  const count = (connection: AdminDevice['connection']) => devices.filter(device => device.connection === connection).length;
  return {
    pharmacies: new Set(devices.map(device => device.pharmacy.id)).size,
    devices: devices.length,
    online: count('online'),
    offline: count('offline'),
    connecting: count('connecting'),
    check: devices.filter(needsCheck).length,
  };
}

// ── 목록 필터(주소에 남긴다: /admin?pharmacy=&status=) ─────────────

export const statusFilterLabels = { check: '점검 필요', online: '연결됨', offline: '검수 중단', connecting: '연결 대기' } as const;
export type StatusFilter = keyof typeof statusFilterLabels;
export interface AdminFilters { pharmacy: string | null; status: StatusFilter | null }

/** 주소의 조건을 읽는다. 없는 약국이나 모르는 값은 전체로 본다. */
export function readFilters(params: URLSearchParams, devices: AdminDevice[]): AdminFilters {
  const pharmacy = params.get('pharmacy');
  const status = params.get('status');
  return {
    pharmacy: devices.some(device => device.pharmacy.id === pharmacy) ? pharmacy : null,
    status: status !== null && Object.hasOwn(statusFilterLabels, status) ? (status as StatusFilter) : null,
  };
}

export function toParams({ pharmacy, status }: AdminFilters) {
  const params = new URLSearchParams();
  if (pharmacy) params.set('pharmacy', pharmacy);
  if (status) params.set('status', status);
  return params;
}

/** 조건에 맞는 장비. 점검이 필요한 장비를 먼저, 그다음 약국 이름·호기 순서로 둔다. */
export function selectDevices(devices: AdminDevice[], { pharmacy, status }: AdminFilters) {
  return devices
    .filter(device => !pharmacy || device.pharmacy.id === pharmacy)
    .filter(device => !status || (status === 'check' ? needsCheck(device) : device.connection === status))
    .sort((a, b) => Number(needsCheck(b)) - Number(needsCheck(a))
      || a.pharmacy.name.localeCompare(b.pharmacy.name, 'ko')
      || a.name.localeCompare(b.name, 'ko', { numeric: true }));
}

export function pharmacyOptions(devices: AdminDevice[]) {
  return [...new Map(devices.map(device => [device.pharmacy.id, device.pharmacy.name]))]
    .map(([value, label]) => ({ value, label }))
    .sort((a, b) => a.label.localeCompare(b.label, 'ko'));
}

export function loadFailureMessage(kind: ApiErrorKind) {
  if (kind === 'network') return '네트워크 연결을 확인한 뒤 다시 시도하세요.';
  if (kind === 'unauthorized') return '로그인이 만료됐습니다. 다시 로그인하세요.';
  return '서버 오류입니다. 잠시 후 다시 시도하세요.';
}
