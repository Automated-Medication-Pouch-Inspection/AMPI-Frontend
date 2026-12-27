import { StatusTag } from '../../../components/ui/StatusTag';
import { resultLabel, resultTone } from '../inspectionRules';
import type { Inspection } from '../types';

/** AI 결과 표시. 기준이 없어 비교하지 않은 건은 "기준을 배우는 중"·"기준 미확정"으로 적는다. */
export function AiResultTag({ item }: { item: Inspection }) {
  return <StatusTag tone={resultTone(item)}>{resultLabel(item)}</StatusTag>;
}
