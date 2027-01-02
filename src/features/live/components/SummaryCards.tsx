import { Link } from 'react-router-dom';
import { serverMode } from '../../../lib/api/mode';
import { noResultLabels } from '../../inspections/constants';
import type { InspectionCounts } from '../../inspections/types';

interface Props {
  counts: InspectionCounts;
  /** 미확인 중 기준 미확정 건수. 서버가 따로 세어 주지 않아 목록을 다 받지 못했으면 null */
  noPattern: number | null;
}

// 상단 집계 3개. 범위는 전체 장비(계획 §5-2 #7 제안). 서버 모드는 서버가 센 값이다.
// 누르면 그 숫자에 들어간 약포지를 검수 이력에서 보여 준다. 미확인은 날짜와 상관없이 세므로 가장 긴 기간(최근 30일)으로 연다.
export function SummaryCards({ counts, noPattern }: Props) {
  const unreadable = counts.unconfirmedUnreadable;
  // AI 이상 가능성에 들어가지 않는 미확인을 밝혀 두 숫자가 다른 이유를 알 수 있게 한다.
  const included = [unreadable && `판독 불가 ${unreadable}건`, noPattern && `${noResultLabels.pattern_unconfirmed} ${noPattern}건`].filter(Boolean).join(' · ');
  return (
    <section className="summary-grid live-summary" aria-label="오늘 검수 집계 · 전체 장비">
      <Link className="summary-card" to="/history">
        <span className="metric-label">오늘 검수한 약포지 · 전체 장비</span>
        <span className="compact-label">오늘 검수</span>
        <strong className="metric-value" data-testid="summary-today">{counts.today.toLocaleString('ko-KR')}</strong>
        <small>포지 촬영 기준{!serverMode && ' · 시연 데이터'}</small>
        <span className="sr-only">검수 이력 보기</span>
      </Link>
      <Link className="summary-card" to="/history?ai=suspected">
        <span className="metric-label">AI 이상 가능성 · 전체 장비</span>
        <span className="compact-label">AI 이상 가능성</span>
        <strong className="metric-value" data-testid="summary-suspected">{counts.todaySuspected}</strong>
        <small>실제 오류 여부는 약사 판정 필요</small>
        <span className="sr-only">검수 이력 보기</span>
      </Link>
      <Link className="summary-card emphasis" to="/history?period=30d&unconfirmed=1">
        <span className="metric-label">미확인 이상 · 전체 장비</span>
        <span className="compact-label">미확인</span>
        <strong className="metric-value" data-testid="summary-unconfirmed">{counts.unconfirmed}</strong>
        <small>{included ? `${included} 포함` : '판독 불가 없음'}</small>
        <span className="sr-only">검수 이력 보기</span>
      </Link>
    </section>
  );
}
