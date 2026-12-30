import { Button } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { formatRecent } from '../../../utils/formatDate';
import { AiResultTag } from '../../inspections/components/AiResultTag';
import { loadMoreUnconfirmed } from '../../inspections/feedPolling';
import { reviewReason } from '../../inspections/inspectionRules';
import type { Inspection } from '../../inspections/types';
import { fromLive } from '../liveSelectors';

interface Props {
  items: Inspection[];
  /** 약국 전체 미확인 수. 서버 모드에서는 목록이 최신 일부라서 items보다 많을 수 있다. */
  total: number;
  hasMore: boolean;
}

// 확인이 필요한 약포지(전체 장비). 약사 판정 전까지 목록에 남는다(V1-305).
export function UnconfirmedList({ items, total, hasMore }: Props) {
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
        <h2 id="unconfirmed-title" ref={headingRef} tabIndex={-1}>확인이 필요한 약포지 · <span data-testid="list-unconfirmed">{total}</span>건</h2>
        <span className="muted">전체 장비</span>
      </div>
      {items.length ? (
        <ul className="review-list">
          {items.map(item => (
            <li className="review-row" key={item.id}>
              <div className="review-text">
                <strong>{item.deviceName} · {item.sequenceNo}</strong>
                <span className="muted">{reviewReason(item)} · {formatRecent(item.capturedAt)}</span>
              </div>
              <AiResultTag item={item} />
              <Link className="button-link primary" to={`/inspections/${item.id}`} state={fromLive} aria-label={`${item.deviceName} ${item.sequenceNo} 약포지 확인`}>
                약포지 확인
              </Link>
            </li>
          ))}
        </ul>
      ) : total === 0 && (
        <p className="empty-state">확인이 필요한 약포지가 없습니다.</p>
      )}
      {hasMore && <MoreUnconfirmed shown={items.length} />}
      <p className="muted list-footnote">약사 판정 전까지 이 목록에 유지됩니다.</p>
    </section>
  );
}

/** 서버 모드: 처음에는 최신 미확인만 받는다. 나머지가 있음을 알리고 누를 때 이어서 받는다. */
function MoreUnconfirmed({ shown }: { shown: number }) {
  const [status, setStatus] = useState<'idle' | 'loading' | 'failed'>('idle');
  async function load() {
    if (status === 'loading') return;
    setStatus('loading');
    try {
      await loadMoreUnconfirmed();
      setStatus('idle');
    } catch {
      setStatus('failed');
    }
  }
  return (
    <div className="review-more">
      <span className="muted" role="status">{status === 'failed' ? '이전 미확인을 받지 못했습니다. 다시 시도하세요.' : `최신 ${shown}건만 표시했습니다.`}</span>
      <Button onClick={() => void load()} loading={status === 'loading'}>이전 미확인 더 보기</Button>
    </div>
  );
}
