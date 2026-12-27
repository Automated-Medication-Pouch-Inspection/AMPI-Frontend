import type { StatusTone } from '../../components/ui/StatusTag';
import { aiResultLabels, noResultLabels } from './constants';
import type { AiResult, Inspection } from './types';

// 이상 판단 규칙(D-021). 미확인 집계·알림·판정 가능 여부·문구가 모두 이 파일을 쓴다.
// 화면에서 aiResult나 status를 직접 비교해 이상인지 정하지 않는다. "일치가 아니면 이상"으로 보면 기준을 배우는 중까지 이상이 된다.

/**
 * 약사가 확인해야 하는 결과인지(이미 판정했는지는 보지 않는다). 백엔드의 REVIEWABLE과 같은 기준이다.
 * 서버가 판정을 받아 주는 대상도 이것뿐이다.
 */
export function needsReview(item: Inspection) {
  return item.status === 'anomaly' || item.status === 'unreadable' || item.status === 'pattern_unconfirmed';
}

/** 미확인: 약사 확인이 필요한데 아직 판정이 없는 건. */
export function isUnconfirmed(item: Inspection) {
  return needsReview(item) && !item.judgment;
}

/** AI가 비교해 이상 가능성·판독 불가로 본 건. AI 오검출 비율처럼 AI 결과를 셀 때 쓴다. */
export function isAiAnomaly(item: Inspection) {
  return item.aiResult === 'suspected' || item.aiResult === 'unreadable';
}

/** 결과 이름. AI가 비교하지 않은 건에는 "AI"를 붙이지 않는다. */
export function resultLabel(item: Inspection) {
  if (item.aiResult) return `AI ${aiResultLabels[item.aiResult]}`;
  return item.status === 'learning' ? noResultLabels.learning : noResultLabels.pattern_unconfirmed;
}

const resultTones: Record<AiResult, StatusTone> = { match: 'ok', suspected: 'warn', unreadable: 'caution' };

export function resultTone(item: Inspection): StatusTone {
  if (item.aiResult) return resultTones[item.aiResult];
  return item.status === 'learning' ? 'neutral' : 'caution';
}

/**
 * 결과 이름 옆에 적는 수량. 예: "기준 3정 · 검출 2".
 * 기준이 없으면 숫자 자리를 비우지 않고 "기준 미확정"으로 적는다. 결과 이름이 이미 기준 상태를 말하면 검출만 적는다.
 */
export function countText(item: Inspection) {
  const detected = `검출 ${item.detectedCount ?? '—'}`;
  if (item.expectedCount !== null) return `기준 ${item.expectedCount}정 · ${detected}`;
  return item.aiResult ? `${noResultLabels.pattern_unconfirmed} · ${detected}` : detected;
}

/** 확인이 필요한 이유. 기준과 검출 수량이 모두 있을 때만 부족·과다를 적는다. */
export function reviewReason(item: Inspection) {
  const { expectedCount: expected, detectedCount: detected } = item;
  if (item.status === 'unreadable' || detected === null) return '판독 불가 · 약사 확인 필요';
  if (expected === null) return `${noResultLabels.pattern_unconfirmed} · 검출 ${detected}정 · 약사 확인 필요`;
  return `${detected < expected ? '정제 부족 의심' : '정제 과다 의심'} · 기준 ${expected}정 · 검출 ${detected}정`;
}
