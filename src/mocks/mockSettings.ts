import { ApiError } from '../lib/api/client';
import type { PrivacyPolicy, Subscription } from '../features/settings/types';
import { demoDevices, demoNow, toKstIso } from './inspections';
import { getMockAuthSnapshot, requireMockMember, requireMockUser, wait } from './mockAuth';

// 개발 전용 가상 설정·구독 서버(S-10·S-12). 서버 연동 시 features/settings/api.ts가 이 파일 대신 실제 요청을 쓴다.
// 권한은 여기(서버)가 검사한다: 구독은 선택한 약국의 관리약사만 볼 수 있다(403, D-013). 화면 숨김으로 대신하지 않는다.

/** Figma S-12 시안의 만료일. 시연 시계(2026-11-25) 기준 36일 남음. */
export const DEMO_EXPIRES_ON = '2026-12-31';

export interface SettingsDevOptions {
  /** 개인정보 정책 요청을 서버 오류(500)로 실패시킨다. */
  failPrivacy: boolean;
  /** 구독 요청을 서버 오류(500)로 실패시킨다. */
  failSubscription: boolean;
  /** 보관 기간. 정책 확정 전이라 기본은 null. 값은 화면 확인용이다. */
  retentionDays: number | null;
  /** 요금제 이름. 정해지지 않아 기본은 null. 값은 화면 확인용이다. */
  planName: string | null;
  /** 라이선스 만료일(YYYY-MM-DD) 또는 없음 */
  expiresOn: string | null;
}

let dev: SettingsDevOptions = { failPrivacy: false, failSubscription: false, retentionDays: null, planName: null, expiresOn: DEMO_EXPIRES_ON };
const listeners = new Set<() => void>();
export function subscribeMockSettings(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }
export function getSettingsDevOptions() { return dev; }
export function setSettingsDevOptions(patch: Partial<SettingsDevOptions>) { dev = { ...dev, ...patch }; listeners.forEach(listener => listener()); }

const DAY_MS = 24 * 3600_000;
/** 시연 시계의 오늘(한국 날짜)에서 만료일까지 남은 일수 */
function daysUntil(date: string) {
  return Math.round((Date.parse(date) - Date.parse(toKstIso(demoNow()).slice(0, 10))) / DAY_MS);
}

async function call() {
  if (!navigator.onLine) throw new ApiError('network', null);
  await wait(getMockAuthSnapshot().dev.delayMs);
}

export async function getPrivacyPolicy(): Promise<PrivacyPolicy> {
  await call();
  requireMockUser();
  if (dev.failPrivacy) throw new ApiError('server', 500);
  return { imageRetentionDays: dev.retentionDays };
}

export async function getSubscription(): Promise<Subscription> {
  await call();
  if (requireMockMember().role !== 'manager') throw new ApiError('forbidden', 403);
  if (dev.failSubscription) throw new ApiError('server', 500);
  return {
    planName: dev.planName,
    deviceCount: demoDevices.length,
    expiresOn: dev.expiresOn,
    daysLeft: dev.expiresOn ? daysUntil(dev.expiresOn) : null,
  };
}
