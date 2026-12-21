import { bucketLabel, chartTitles, formatCount } from '../statsRules';
import type { StatsResult } from '../types';

// 가로 막대(시안 S-11 "시간대별 검수 건수"). 일 단위는 시간대별, 주·월 단위는 날짜별로 그린다.
// 각 줄은 "09–10시 126포"처럼 글자로 읽히고, 막대는 보조 표시라 화면 읽기 프로그램에서 숨긴다.
export function StatsChart({ result, titleId }: { result: StatsResult; titleId: string }) {
  const max = Math.max(0, ...result.buckets.map(bucket => bucket.count));
  return (
    <>
      <div className="panel-heading">
        <h2 id={titleId}>{chartTitles[result.bucketKind]}</h2>
      </div>
      {result.total === 0 ? (
        <p className="empty-state" data-testid="stats-empty">이 기간에는 검수 기록이 없습니다.</p>
      ) : (
        <ol className={`stats-bars ${result.bucketKind}`} aria-labelledby={titleId} data-testid="stats-bars">
          {result.buckets.map(bucket => (
            <li key={bucket.key}>
              <span className="stats-bar-label">{bucketLabel(result.bucketKind, bucket.key)}</span>
              <span className="stats-bar-track" aria-hidden="true">
                <span className="stats-bar" style={{ width: max ? `${(bucket.count / max) * 100}%` : 0 }} />
              </span>
              <span className="stats-bar-value num">{formatCount(bucket.count)}포</span>
            </li>
          ))}
        </ol>
      )}
      <p className="muted small list-footnote num" data-testid="stats-sum">선택 기간 합계 {formatCount(result.total)}포</p>
    </>
  );
}
