import { Link } from 'react-router-dom';
import { AiResultTag } from '../../inspections/components/AiResultTag';
import { DecisionTag } from '../../inspections/components/DecisionTag';
import { needsReview } from '../../inspections/inspectionRules';
import type { Device, Inspection } from '../../inspections/types';
import { fromLive } from '../liveSelectors';

// 최근 약포지 판정(선택 장비, 최신 8건). 각 타일은 S-04 링크다.
export function RecentTimeline({ device, items, emptyText }: { device: Device; items: Inspection[]; emptyText: string }) {
  return (
    <section className="panel" aria-labelledby="timeline-title">
      <div className="panel-heading">
        <h2 id="timeline-title">최근 약포지 판정 · {device.name}</h2>
        <span className="muted">최신순 {items.length}건</span>
      </div>
      {items.length ? (
        <ol className="timeline">
          {items.map(item => (
            <li key={item.id}>
              <Link to={`/inspections/${item.id}`} state={fromLive} className={needsReview(item) ? 'timeline-item needs-review' : 'timeline-item'}>
                <strong>{item.sequenceNo}</strong>
                <span>기준 {item.expectedCount ?? '—'} · 검출 {item.detectedCount ?? '—'}</span>
                <span className="tag-row">
                  <AiResultTag item={item} />
                  {needsReview(item) && <DecisionTag item={item} />}
                </span>
              </Link>
            </li>
          ))}
        </ol>
      ) : (
        <p className="muted">{emptyText}</p>
      )}
    </section>
  );
}
