import type { ApiErrorKind } from '../../lib/api/client';
import type { ExportFormat, StatsQuery, StatsResult, StatsUnit } from './types';

// 통계 화면(S-11)의 주소 규칙·문구·계산. 문구를 바꿀 때는 이 파일만 고친다.

export const unitLabels: Record<StatsUnit, string> = { day: '일', week: '주', month: '월' };
const units = Object.keys(unitLabels) as StatsUnit[];
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** YYYY-MM-DD가 실제로 있는 날짜인지 */
export function isValidDate(value: string) {
  if (!DATE_PATTERN.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/** 주소(`/stats?unit=&date=`) → 조회 조건. 알 수 없는 값은 기본값(일 단위·오늘)으로 둔다. */
export function parseStatsQuery(params: URLSearchParams): StatsQuery {
  const unit = params.get('unit');
  const date = params.get('date');
  return { unit: units.includes(unit as StatsUnit) ? (unit as StatsUnit) : 'day', date: date && isValidDate(date) ? date : null };
}

/** 기본값(일 단위·오늘)은 주소에 쓰지 않는다. */
export function toStatsParams(query: StatsQuery) {
  const params = new URLSearchParams();
  if (query.unit !== 'day') params.set('unit', query.unit);
  if (query.date) params.set('date', query.date);
  return params;
}

const weekdays = ['일', '월', '화', '수', '목', '금', '토'];

function parts(date: string) {
  const [y, m, d] = date.split('-').map(Number);
  return { y, m, d, weekday: weekdays[new Date(Date.UTC(y, m - 1, d)).getUTCDay()] };
}

/** 2026-11-23 → "11월 23일(월)" */
export function dayLabel(date: string) {
  const { m, d, weekday } = parts(date);
  return `${m}월 ${d}일(${weekday})`;
}

/** 조회 기간 문구. 예: "2026년 11월 23일(월) ~ 11월 25일(수)" */
export function rangeText({ from, to }: StatsResult['range']) {
  const start = parts(from);
  if (from === to) return `${start.y}년 ${dayLabel(from)}`;
  const end = parts(to);
  const endText = start.y === end.y ? dayLabel(to) : `${end.y}년 ${dayLabel(to)}`;
  return `${start.y}년 ${dayLabel(from)} ~ ${endText}`;
}

/** 주·월이 오늘에서 끊겼는지(오늘까지만 집계) */
export function isCutAtToday(result: StatsResult) {
  return result.unit !== 'day' && result.range.to === result.today;
}

/** 막대 이름. 시간대는 "09–10시", 날짜는 "11월 23일(월)" */
export function bucketLabel(kind: StatsResult['bucketKind'], key: string) {
  if (kind === 'date') return dayLabel(key);
  const hour = Number(key);
  return `${String(hour).padStart(2, '0')}–${String(hour + 1).padStart(2, '0')}시`;
}

export const chartTitles: Record<StatsResult['bucketKind'], string> = { hour: '시간대별 검수 건수', date: '날짜별 검수 건수' };

export const formatCount = (value: number) => value.toLocaleString('ko-KR');

/** 이상 건수 = AI 이상 가능성 + 판독 불가(시안 S-11 카드) */
export const anomalyCount = (result: StatsResult) => result.suspected + result.unreadable;

/**
 * 오검출 비율(D-016) = AI 오검출 판정 ÷ 판정을 마친 이상 건. 판정을 마친 건이 없으면 null(표시하지 않음).
 * 퍼센트는 정수로 반올림한다.
 */
export function falsePositiveRate(result: Pick<StatsResult, 'judged' | 'falsePositive'>): number | null {
  return result.judged > 0 ? Math.round((result.falsePositive / result.judged) * 100) : null;
}

/** 비율 카드 아래 설명. 예: "판정 완료 16건 중 5건 · 미판정 2건" */
export function rateDetail(result: StatsResult) {
  const unjudged = anomalyCount(result) - result.judged;
  const base = `판정 완료 ${formatCount(result.judged)}건 중 ${formatCount(result.falsePositive)}건`;
  return unjudged > 0 ? `${base} · 미판정 ${formatCount(unjudged)}건` : base;
}

/** 비율을 표시하지 못할 때의 안내(시안 S-11 아래 안내 상자). 비율이 있으면 null. */
export function rateUnavailable(result: StatsResult): { title: string; detail: string } | null {
  if (falsePositiveRate(result) !== null) return null;
  const anomalies = anomalyCount(result);
  return {
    title: '오검출 비율을 표시할 수 없습니다',
    detail: anomalies === 0
      ? '이 기간에 AI가 이상 가능성이나 판독 불가로 본 약포지가 없습니다.'
      : `약사가 판정을 마친 이상 건이 없습니다. 미판정 ${formatCount(anomalies)}건을 판정하면 비율이 계산됩니다.`,
  };
}

export function loadFailureMessage(kind: ApiErrorKind) {
  if (kind === 'network') return '네트워크 연결을 확인한 뒤 다시 시도하세요.';
  if (kind === 'unauthorized') return '로그인이 만료됐습니다. 다시 로그인하세요.';
  if (kind === 'forbidden') return '이 약국의 통계를 볼 권한이 없습니다.';
  return '잠시 후 다시 시도하세요.';
}

export const formatLabels: Record<ExportFormat, string> = { csv: 'CSV', pdf: 'PDF' };

export function exportFailureMessage(format: ExportFormat, kind: ApiErrorKind) {
  return `${formatLabels[format]} 파일을 만들지 못했습니다. ${loadFailureMessage(kind)}`;
}
