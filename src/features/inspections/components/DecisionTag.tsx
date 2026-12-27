import { StatusTag } from '../../../components/ui/StatusTag';
import { recordedDecisionLabels, unconfirmedLabel } from '../constants';
import { isUnconfirmed } from '../inspectionRules';
import type { Inspection } from '../types';

/** 약사 판정 표시. 확인이 필요한데 판정이 없으면 미확인, 확인 대상이 아니면 —. AI 결과와 섞지 않는다. */
export function DecisionTag({ item }: { item: Inspection }) {
  const { judgment } = item;
  if (!judgment) return isUnconfirmed(item) ? <StatusTag tone="danger">{unconfirmedLabel}</StatusTag> : <span className="muted">—</span>;
  return <StatusTag tone={judgment.decision === 'error' ? 'error' : 'info'}>{recordedDecisionLabels[judgment.decision]}</StatusTag>;
}
