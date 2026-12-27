import { ApiError } from '../lib/api/client';
import { aiResultLabels, recordedDecisionLabels, errorTypeLabels, unconfirmedLabel } from '../features/inspections/constants';
import { isAiAnomaly, isUnconfirmed, resultLabel } from '../features/inspections/inspectionRules';
import type { Inspection } from '../features/inspections/types';
import { isValidDate } from '../features/stats/statsRules';
import type { ExportFormat, StatsFile, StatsQuery, StatsResult } from '../features/stats/types';
import { DEMO_TODAY, demoNow, shiftDate, toKstIso } from './inspections';
import { requireMockMember, wait } from './mockAuth';
import { getSnapshot } from './mockStore';

// 개발 전용 가상 통계 서버(S-11). 서버 연동 시 features/stats/api.ts가 이 파일 대신 실제 요청을 쓴다.
// 실시간 검수·판정과 같은 메모리 저장소(mockStore)를 집계하므로, 오늘 판정한 결과도 다음 조회에 들어간다.
// 권한은 여기(서버)가 검사한다: 선택한 약국의 모든 역할이 볼 수 있다(임시값, 회의 안건 42).

export interface StatsDevOptions {
  /** 통계 조회를 서버 오류(500)로 실패시킨다. */
  failStats: boolean;
  /** 내보내기를 서버 오류(500)로 실패시킨다. */
  failExport: boolean;
  /** 응답 지연(ms) */
  delayMs: number;
}

let dev: StatsDevOptions = { failStats: false, failExport: false, delayMs: 400 };
const listeners = new Set<() => void>();
export function subscribeMockStats(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }
export function getStatsDevOptions() { return dev; }
export function setStatsDevOptions(patch: Partial<StatsDevOptions>) { dev = { ...dev, ...patch }; listeners.forEach(listener => listener()); }

async function call() {
  if (!navigator.onLine) throw new ApiError('network', null);
  await wait(dev.delayMs);
  if (!navigator.onLine) throw new ApiError('network', null);
  requireMockMember();
}

function weekday(date: string) {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** 다음 달 1일의 하루 전 = 그 달 말일 */
function monthEnd(date: string) {
  const [y, m] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

/**
 * 기간 규칙(임시값, 회의 안건 41): 일은 그날, 주는 월~일, 월은 달력 한 달. 오늘이 들어 있으면 오늘까지만 본다.
 * 날짜가 없거나 오늘보다 뒤면 오늘을 기준으로 한다.
 */
function resolve(query: StatsQuery) {
  const today = DEMO_TODAY;
  const date = query.date && isValidDate(query.date) && query.date <= today ? query.date : today;
  let from = date;
  let to = date;
  if (query.unit === 'week') {
    from = shiftDate(date, (weekday(date) + 6) % 7);
    to = shiftDate(from, -6);
  } else if (query.unit === 'month') {
    from = `${date.slice(0, 8)}01`;
    to = monthEnd(date);
  }
  return { unit: query.unit, date, today, range: { from, to: to > today ? today : to } };
}

function itemsIn(range: { from: string; to: string }) {
  const { inspections, archive } = getSnapshot();
  return [...archive, ...inspections]
    .filter(item => {
      const day = item.capturedAt.slice(0, 10);
      return day >= range.from && day <= range.to;
    })
    .sort((a, b) => a.capturedAt.localeCompare(b.capturedAt));
}

function summarize(query: StatsQuery): { result: StatsResult; items: Inspection[] } {
  const resolved = resolve(query);
  const items = itemsIn(resolved.range);
  const anomalies = items.filter(isAiAnomaly);
  const judged = anomalies.filter(item => item.judgment);
  const counts = new Map<string, number>();
  let buckets: StatsResult['buckets'];
  if (resolved.unit === 'day') {
    // 촬영이 있었던 첫 시간대부터 마지막 시간대까지(사이의 빈 시간대는 0포로 둔다)
    items.forEach(item => { const hour = item.capturedAt.slice(11, 13); counts.set(hour, (counts.get(hour) ?? 0) + 1); });
    const hours = [...counts.keys()].map(Number);
    buckets = hours.length
      ? Array.from({ length: Math.max(...hours) - Math.min(...hours) + 1 }, (_, index) => {
        const key = String(Math.min(...hours) + index).padStart(2, '0');
        return { key, count: counts.get(key) ?? 0 };
      })
      : [];
  } else {
    items.forEach(item => { const day = item.capturedAt.slice(0, 10); counts.set(day, (counts.get(day) ?? 0) + 1); });
    buckets = [];
    for (let day = resolved.range.from; day <= resolved.range.to; day = shiftDate(day, -1)) buckets.push({ key: day, count: counts.get(day) ?? 0 });
  }
  return {
    items,
    result: {
      ...resolved,
      generatedAt: toKstIso(demoNow()),
      total: items.length,
      suspected: items.filter(item => item.aiResult === 'suspected').length,
      unreadable: items.filter(item => item.aiResult === 'unreadable').length,
      judged: judged.length,
      falsePositive: judged.filter(item => item.judgment?.decision === 'false-positive').length,
      bucketKind: resolved.unit === 'day' ? 'hour' : 'date',
      buckets,
    },
  };
}

export async function getStats(query: StatsQuery): Promise<StatsResult> {
  await call();
  if (dev.failStats) throw new ApiError('server', 500);
  return summarize(query).result;
}

// ── 내보내기(D-015: 조회한 기간 전체, 이미지 제외) ─────────────────

/** 스프레드시트가 수식으로 읽지 않도록 =·+·-·@·탭·CR로 시작하는 값 앞에 '를 붙이고, 필요하면 따옴표로 감싼다. */
function csvCell(value: string | number) {
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

const toLocal = (iso: string) => `${iso.slice(0, 10)} ${iso.slice(11, 19)}`;

/** 열 구성(임시값, 회의 안건 43): 메모는 개인정보가 들어갈 수 있어 넣지 않는다. 이미지도 넣지 않는다(D-015). */
const csvHeader = ['촬영 시각', '장비', '번호', '기준 개수', '검출 개수', 'AI 판정', '약사 판정', '오류 유형', '판정자', '판정 시각'];

function buildCsv(items: Inspection[]) {
  const rows = items.map(item => {
    const judgment = item.judgment;
    const decision = judgment ? recordedDecisionLabels[judgment.decision] : isUnconfirmed(item) ? unconfirmedLabel : '';
    return [
      toLocal(item.capturedAt), item.deviceName, item.sequenceNo, item.expectedCount ?? '', item.detectedCount ?? '',
      item.aiResult ? aiResultLabels[item.aiResult] : resultLabel(item), decision,
      judgment?.decision === 'error' && judgment.errorType ? errorTypeLabels[judgment.errorType] : '',
      judgment?.judgedBy ?? '', judgment ? toLocal(judgment.judgedAt) : '',
    ].map(csvCell).join(',');
  });
  // 엑셀이 한글을 깨뜨리지 않도록 UTF-8 BOM을 붙인다.
  return new Blob(['\uFEFF', [csvHeader.join(','), ...rows].join('\r\n'), '\r\n'], { type: 'text/csv;charset=utf-8' });
}

/**
 * 시연용 PDF(임시값, 회의 안건 44). 실제 PDF 양식·한글 글꼴은 서버가 정한다.
 * 가상 서버는 글꼴을 넣지 않으므로 숫자 요약만 영문(ASCII)으로 적는다.
 */
function buildPdf(result: StatsResult) {
  const rate = result.judged ? `${Math.round((result.falsePositive / result.judged) * 100)}%` : '-';
  const lines = [
    'AMPI inspection statistics (demo file)',
    `Period: ${result.range.from} - ${result.range.to} (${result.unit})`,
    `Inspections: ${result.total}`,
    `AI suspected: ${result.suspected} / unreadable: ${result.unreadable}`,
    `Judged anomalies: ${result.judged} / AI false positive: ${result.falsePositive} (${rate})`,
    `Generated: ${result.generatedAt}`,
    'Images are not included. The real layout will be provided by the server.',
  ];
  const text = lines.map((line, index) => `BT /F1 12 Tf 56 ${780 - index * 22} Td (${line.replace(/[\\()]/g, '\\$&')}) Tj ET`).join('\n');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${text.length} >>\nstream\n${text}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let body = '%PDF-1.4\n';
  const offsets = objects.map((object, index) => {
    const offset = body.length;
    body += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map(offset => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')}`;
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new Blob([body], { type: 'application/pdf' });
}

export async function exportStats(query: StatsQuery, format: ExportFormat): Promise<StatsFile> {
  await call();
  if (dev.failExport) throw new ApiError('server', 500);
  const { result, items } = summarize(query);
  const fileName = `ampi-stats-${result.range.from}_${result.range.to}.${format}`;
  return { blob: format === 'csv' ? buildCsv(items) : buildPdf(result), fileName };
}
