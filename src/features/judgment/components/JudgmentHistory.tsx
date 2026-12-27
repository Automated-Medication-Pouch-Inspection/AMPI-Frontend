import { formatDate } from '../../../utils/formatDate';
import { recordedDecisionLabels, errorTypeLabels } from '../../inspections/constants';
import type { Inspection, Judgment } from '../../inspections/types';

// 판정 기록(V1-410 "수정 기록 보존"). 재판정이 한 번이라도 있었던 건에만 보인다. 최신 판정부터 보여 준다.
export function JudgmentHistory({ item }: { item: Inspection }) {
  if (!item.judgment || item.judgmentHistory.length === 0) return null;
  const entries: { judgment: Judgment; current: boolean }[] = [
    { judgment: item.judgment, current: true },
    ...[...item.judgmentHistory].reverse().map(judgment => ({ judgment, current: false })),
  ];
  return (
    <section className="judgment-history" aria-labelledby="judgment-history-title">
      <h3 id="judgment-history-title">판정 기록 <span className="muted small">{entries.length}건</span></h3>
      <ol className="judgment-history-list">
        {entries.map(({ judgment, current }, index) => (
          <li key={`${judgment.judgedAt}-${index}`} data-testid="judgment-history-entry">
            <span className="judgment-history-label">{current ? '현재 판정' : index === entries.length - 1 ? '최초 판정' : '변경 전 판정'}</span>
            <span>
              <strong>{recordedDecisionLabels[judgment.decision]}</strong>
              {judgment.errorType ? ` · ${errorTypeLabels[judgment.errorType]}` : ''}
              {judgment.decision === 'error' ? ` · 조치 ${judgment.actionDone ? '완료' : '미완료'}` : ''}
            </span>
            <span className="muted">{judgment.judgedBy} · <time dateTime={judgment.judgedAt}>{formatDate(judgment.judgedAt)}</time></span>
            {judgment.memo && <span className="muted small">메모: {judgment.memo}</span>}
          </li>
        ))}
      </ol>
    </section>
  );
}
