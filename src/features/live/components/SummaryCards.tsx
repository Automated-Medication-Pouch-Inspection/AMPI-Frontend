import { noResultLabels } from '../../inspections/constants';
import { isUnconfirmed } from '../../inspections/inspectionRules';
import type { Inspection } from '../../inspections/types';

// 상단 집계 3개. 범위는 전체 장비(계획 §5-2 #7 제안). 시연 데이터 건수 기준이다.
export function SummaryCards({ items }: { items: Inspection[] }) {
  const suspected = items.filter(item => item.aiResult === 'suspected').length;
  const unconfirmed = items.filter(isUnconfirmed);
  const unreadable = unconfirmed.filter(item => item.status === 'unreadable').length;
  const noPattern = unconfirmed.filter(item => item.status === 'pattern_unconfirmed').length;
  // AI 이상 가능성에 들어가지 않는 미확인을 밝혀 두 숫자가 다른 이유를 알 수 있게 한다.
  const included = [unreadable && `판독 불가 ${unreadable}건`, noPattern && `${noResultLabels.pattern_unconfirmed} ${noPattern}건`].filter(Boolean).join(' · ');
  return (
    <section className="summary-grid live-summary" aria-label="오늘 검수 집계 · 전체 장비">
      <div className="summary-card">
        <span className="metric-label">오늘 검수한 약포지 · 전체 장비</span>
        <span className="compact-label">오늘 검수</span>
        <strong className="metric-value">{items.length.toLocaleString('ko-KR')}</strong>
        <small>포지 촬영 기준 · 시연 데이터</small>
      </div>
      <div className="summary-card">
        <span className="metric-label">AI 이상 가능성 · 전체 장비</span>
        <span className="compact-label">AI 이상 가능성</span>
        <strong className="metric-value">{suspected}</strong>
        <small>실제 오류 여부는 약사 판정 필요</small>
      </div>
      <div className="summary-card emphasis">
        <span className="metric-label">미확인 이상 · 전체 장비</span>
        <span className="compact-label">미확인</span>
        <strong className="metric-value" data-testid="summary-unconfirmed">{unconfirmed.length}</strong>
        <small>{included ? `${included} 포함` : '판독 불가 없음'}</small>
      </div>
    </section>
  );
}
