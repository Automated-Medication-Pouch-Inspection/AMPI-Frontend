import { Button } from 'antd';
import { Link } from 'react-router-dom';
import { formatRecent } from '../../../utils/formatDate';
import { AiResultTag } from '../../inspections/components/AiResultTag';
import { MaskedImage } from '../../inspections/components/MaskedImage';
import type { Device } from '../../inspections/types';
import type { Neighbor } from '../useInspectionDetail';
import type { EntryState } from '../useReturnTarget';

interface Props {
  previous: Neighbor;
  next: Neighbor;
  device: Device | undefined;
  pastRecord: boolean;
  entryState: EntryState;
}

// 직전·직후 약포지. 이동해도 진입 정보(state)를 넘겨 복귀 위치를 유지한다.
export function NeighborCaptures({ previous, next, device, pastRecord, entryState }: Props) {
  const slots = [{ label: '직전 약포지', neighbor: previous }, { label: '직후 약포지', neighbor: next }];
  return (
    <section className="neighbor-grid" aria-label="직전·직후 약포지">
      {slots.map(({ label, neighbor }) => {
        const item = neighbor.status === 'ready' ? neighbor.item : null;
        return (
        <div className="panel neighbor" key={label}>
          <h3 tabIndex={-1}>{label}{item ? ` · ${item.sequenceNo}` : ''}</h3>
          {item ? (
            <>
              <MaskedImage item={item} device={device} pastRecord={pastRecord} size="small" />
              <div className="capture-meta">
                <AiResultTag item={item} />
                <span className="muted">{formatRecent(item.capturedAt)}</span>
              </div>
              <Link to={`/inspections/${item.id}`} state={entryState}>
                {item.sequenceNo} 판정 화면 보기
              </Link>
            </>
          ) : neighbor.status === 'error' ? (
            <>
              <p className="muted" role="alert">{label}를 불러오지 못했습니다.</p>
              {/* 누르면 이 버튼이 사라지므로 포커스를 칸 제목으로 옮긴다. */}
              <Button onClick={event => { event.currentTarget.closest('.neighbor')?.querySelector('h3')?.focus(); neighbor.retry(); }} aria-label={`${label} 다시 불러오기`}>다시 시도</Button>
            </>
          ) : (
            <p className="muted">{neighbor.status === 'loading' ? `${label}를 불러오는 중…` : `${label}가 없습니다.`}</p>
          )}
        </div>
        );
      })}
    </section>
  );
}
