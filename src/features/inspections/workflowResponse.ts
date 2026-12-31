import { count, invalid, list, nullable, record, text } from '../../lib/api/parse';
import { toInspection } from './feedResponse';
import type { HistoryPage, Inspection, InspectionId, SaveResult } from './types';

// 약포지 상세·판정 저장·이력 응답(서버 형식 → 화면 형식). 형식은 AMPI-Backend app/schemas/inspection_workflow.py 기준(2026-12-28, 0b1938a).

export interface InspectionAnswer {
  item: Inspection;
  /** 같은 장비·같은 한국 날짜의 직전·직후 약포지. 없으면 null */
  previousId: InspectionId | null;
  nextId: InspectionId | null;
}

export function toInspectionAnswer(value: unknown): InspectionAnswer {
  const detail = record(value);
  return { item: toInspection(detail), previousId: nullable(detail.prevId, text), nextId: nullable(detail.nextId, text) };
}

/** 저장했다는 답이면 보낸 약포지에 판정이 있어야 한다. */
export function toSaveResult(value: unknown, id: InspectionId): SaveResult {
  const result = record(value);
  const inspection = toInspection(result.inspection);
  if (inspection.id !== id || !inspection.judgment) return invalid();
  return { inspection, unconfirmedCount: count(result.unconfirmedCount) };
}

function day(value: unknown): string {
  const date = text(value);
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : invalid();
}

function positive(value: unknown): number { return count(value) || invalid(); }

export function toHistoryPage(value: unknown): HistoryPage {
  const page = record(value);
  const range = record(page.range);
  return {
    items: list(page.items, toInspection),
    total: count(page.total),
    page: positive(page.page),
    pageSize: positive(page.pageSize),
    range: { from: day(range.from), to: day(range.to) },
  };
}
