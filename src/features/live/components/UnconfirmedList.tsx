import { useEffect, useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { formatTime } from '../../../utils/formatDate';
import { AiResultTag } from '../../inspections/components/AiResultTag';
import { reviewReason } from '../../inspections/inspectionRules';
import type { Inspection } from '../../inspections/types';
import { fromLive } from '../liveSelectors';

// 확인이 필요한 약포지(전체 장비). 약사 판정 전까지 목록에 남는다(V1-305).
export function UnconfirmedList({ items }: { items: Inspection[] }) {
  const location = useLocation();
  const headingRef = useRef<HTMLHeadingElement>(null);
  // 합산 알림의 "미확인 목록 보기"로 들어오면 목록 제목으로 포커스를 옮긴다(팀 결정 17 임시값).
  const focusList = (location.state as { focus?: string } | null)?.focus === 'unconfirmed';
  useEffect(() => {
    if (!focusList) return;
    headingRef.current?.scrollIntoView({ block: 'start' });
    headingRef.current?.focus();
  }, [focusList, location.key]);

  return (
    <section className="panel" aria-labelledby="unconfirmed-title">
      <div className="panel-heading">
        <h2 id="unconfirmed-title" ref={headingRef} tabIndex={-1}>확인이 필요한 약포지 · <span data-testid="list-unconfirmed">{items.length}</span>건</h2>
        <span className="muted">전체 장비</span>
      </div>
      {items.length ? (
        <ul className="review-list">
          {items.map(item => (
            <li className="review-row" key={item.id}>
              <div className="review-text">
                <strong>{item.deviceName} · {item.sequenceNo}</strong>
                <span className="muted">{reviewReason(item)} · {formatTime(item.capturedAt)}</span>
              </div>
              <AiResultTag item={item} />
              <Link className="button-link primary" to={`/inspections/${item.id}`} state={fromLive} aria-label={`${item.deviceName} ${item.sequenceNo} 약포지 확인`}>
                약포지 확인
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="empty-state">확인이 필요한 약포지가 없습니다.</p>
      )}
      <p className="muted list-footnote">약사 판정 전까지 이 목록에 유지됩니다.</p>
    </section>
  );
}
