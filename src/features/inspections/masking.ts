import type { Device, Inspection } from './types';

/**
 * 이미지 표시 조건(계획 §3-3-2): 이미지 마스킹 = 정상 그리고 장비 마스킹 = 정상.
 * 알 수 없음은 차단한다(fail closed).
 * 지난 기록(pastRecord)은 촬영 당시 이미지에 기록된 마스킹 상태로만 판단한다.
 * 장비 마스킹 상태는 지금 상태라서 지난 기록에는 맞지 않는다.
 */
export function canShowImage(item: Inspection, device: Device | undefined, pastRecord = false) {
  return !isMaskingBlocked(item, device, pastRecord) && item.image.url !== null;
}

export function isMaskingBlocked(item: Inspection, device: Device | undefined, pastRecord = false) {
  if (item.image.maskingStatus !== 'ok') return true;
  return !pastRecord && device?.maskingStatus !== 'ok';
}
