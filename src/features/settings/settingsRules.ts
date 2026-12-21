import type { StatusTone } from '../../components/ui/StatusTag';
import type { ApiErrorKind } from '../../lib/api/client';
import type { Device } from '../inspections/types';
import type { Subscription } from './types';

// 설정 화면(S-10·S-12)의 문구·표시 기준. 문구를 바꿀 때는 이 파일만 고친다.

/** 임시값(회의 안건 40): 만료 30일 전부터 "곧 만료"로 표시한다. */
export const EXPIRY_WARNING_DAYS = 30;

type LicenseState = 'active' | 'expiring' | 'expired' | 'unknown';

function licenseState({ daysLeft }: Subscription): LicenseState {
  if (daysLeft === null) return 'unknown';
  if (daysLeft < 0) return 'expired';
  return daysLeft <= EXPIRY_WARNING_DAYS ? 'expiring' : 'active';
}

const licenseTags: Record<LicenseState, { tone: StatusTone; label: string }> = {
  active: { tone: 'ok', label: '이용 중' },
  expiring: { tone: 'warn', label: '곧 만료' },
  expired: { tone: 'danger', label: '만료' },
  unknown: { tone: 'neutral', label: '확인 필요' },
};

export function licenseTag(subscription: Subscription) { return licenseTags[licenseState(subscription)]; }

export function daysLeftText(daysLeft: number) {
  if (daysLeft < 0) return `${-daysLeft}일 지남`;
  return daysLeft === 0 ? '오늘까지' : `${daysLeft}일 남음`;
}

/** 만료가 가깝거나 지났을 때의 안내. 만료 후 검수를 막을지는 정하지 않았으므로 그 내용은 적지 않는다(회의 안건 40). */
export function licenseNotice(subscription: Subscription): { title: string; detail: string } | null {
  const contact = '갱신은 MEDILUX 운영팀에 문의하세요. 이 화면에서는 바꿀 수 없습니다.';
  switch (licenseState(subscription)) {
    case 'expiring': return { title: subscription.daysLeft === 0 ? '라이선스가 오늘 만료됩니다' : `라이선스가 ${subscription.daysLeft}일 뒤 만료됩니다`, detail: contact };
    case 'expired': return { title: '라이선스가 만료됐습니다', detail: contact };
    default: return null;
  }
}

/** 마스킹 요약(V1-803). 정상이 아닌 장비가 하나라도 있으면 그 수를 적는다. */
export function maskingSummary(devices: Device[]): { tone: StatusTone; label: string } {
  const failed = devices.filter(device => device.maskingStatus !== 'ok').length;
  if (!devices.length) return { tone: 'neutral', label: '등록된 장비 없음' };
  return failed ? { tone: 'danger', label: `${failed}대 확인 필요` } : { tone: 'ok', label: '모든 장비 작동' };
}

/** 팝업을 껐을 때의 주의 문구(V1-801). 놓칠 수 있는 정도를 소리 설정에 따라 다르게 적는다. */
export function popupOffWarning(soundOn: boolean) {
  return soundOn
    ? '이상 약포지가 촬영되면 소리만 나고 팝업은 뜨지 않습니다. 상단의 미확인 건수와 미확인 목록을 확인하세요.'
    : '소리와 팝업이 모두 꺼져 있어 이상 약포지가 촬영돼도 바로 알 수 없습니다. 상단의 미확인 건수와 미확인 목록을 자주 확인하세요.';
}

export function loadFailureMessage(kind: ApiErrorKind) {
  if (kind === 'network') return '네트워크 연결을 확인한 뒤 다시 시도하세요.';
  if (kind === 'unauthorized') return '로그인이 만료됐습니다. 다시 로그인하세요.';
  return '잠시 후 다시 시도하세요.';
}
