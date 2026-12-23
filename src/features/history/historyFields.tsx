import type { ReactNode } from 'react';
import { formatDate } from '../../utils/formatDate';
import { AiResultTag } from '../inspections/components/AiResultTag';
import { DecisionTag } from '../inspections/components/DecisionTag';
import { errorTypeLabels } from '../inspections/constants';
import type { Inspection } from '../inspections/types';

interface HistoryField {
  key: string;
  title: string;
  render: (item: Inspection) => ReactNode;
}

// 검수 이력에 표시할 항목과 값은 여기서 관리한다. 표와 카드는 배치만 담당한다.
export const historyFields: readonly HistoryField[] = [
  { title: '촬영 시각', key: 'capturedAt', render: item => <span className="num">{formatDate(item.capturedAt)}</span> },
  { title: '장비 / 약포지', key: 'device', render: item => `${item.deviceName} · ${item.sequenceNo}` },
  { title: '기준 / 검출', key: 'count', render: item => <span className="num">{item.expectedCount} / {item.detectedCount ?? '—'}</span> },
  { title: 'AI 결과', key: 'ai', render: item => <AiResultTag result={item.aiResult} /> },
  {
    title: '약사 판정',
    key: 'decision',
    render: item => (
      <span className="decision-cell">
        <DecisionTag judgment={item.judgment} needsReview={item.aiResult !== 'match'} />
        {item.judgment?.errorType && <span className="muted small">{errorTypeLabels[item.judgment.errorType]}</span>}
      </span>
    ),
  },
  { title: '판정자', key: 'judgedBy', render: item => item.judgment?.judgedBy ?? '—' },
];

export function historyDetailLink(item: Inspection, currentUrl: string) {
  return {
    to: `/inspections/${item.id}`,
    state: { from: { screen: 'history', url: currentUrl } },
    'aria-label': `${item.deviceName} ${item.sequenceNo} 상세 보기`,
  };
}
