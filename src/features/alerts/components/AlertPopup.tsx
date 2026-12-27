import { Button } from 'antd';
import { useEffect, useRef, type FocusEvent, type KeyboardEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { requestLeave } from '../../../components/ui/leaveGuard';
import { formatTime } from '../../../utils/formatDate';
import { countText, isUnconfirmed, resultLabel } from '../../inspections/inspectionRules';
import { canShowImage } from '../../inspections/masking';
import { MaskedImage } from '../../inspections/components/MaskedImage';
import { findDevice, useInspectionStore } from '../../inspections/useInspectionStore';
import type { Inspection } from '../../inspections/types';
import { clearAlerts, useAlerts } from '../alertStore';

/**
 * 이상 알림(V1-605). 작업을 막지 않도록 모달이 아닌 화면 오른쪽 아래 카드로 띄우고 포커스를 빼앗지 않는다.
 * - 한 건: 해당 약포지 정보와 "약포지 확인" → 해당 ID의 S-04
 * - 여러 건: 건수로 묶고 "미확인 목록 보기" → S-03 미확인 목록(팀 결정 17 임시값)
 * - 닫기·Esc: 팝업만 닫는다. 약사 판정·미확인 수는 바뀌지 않는다.
 * - 마스킹이 정상이 아니면 썸네일 <img>를 만들지 않고 문구만 보인다(계획 §3-3-4).
 */
export function AlertPopup() {
  const { pending, soundOn } = useAlerts();
  const { inspections, devices } = useInspectionStore();
  const navigate = useNavigate();
  const location = useLocation();
  const returnFocus = useRef<HTMLElement | null>(null);

  // 판정이 끝난 건은 알림에서 뺀다(다른 화면에서 저장한 경우).
  const items = pending
    .map(alert => inspections.find(item => item.id === alert.id))
    .filter((item): item is Inspection => !!item && isUnconfirmed(item));

  function restoreFocus() {
    const target = returnFocus.current;
    returnFocus.current = null;
    requestAnimationFrame(() => {
      if (target?.isConnected) target.focus();
      else document.getElementById('main-content')?.focus();
    });
  }

  function close() {
    clearAlerts();
    restoreFocus();
  }

  function confirm() {
    if (items.length === 1) {
      // 보고 있는 약포지가 이상으로 바뀐 경우다. 이동하면 저장 뒤 돌아갈 화면이 자기 자신이 되므로 알림만 닫는다.
      if (location.pathname === `/inspections/${items[0].id}`) {
        close();
        return;
      }
      const from = `${location.pathname}${location.search}`;
      requestLeave(() => {
        clearAlerts();
        navigate(`/inspections/${items[0].id}`, { state: { from: { screen: 'alert', url: from } } });
      });
    } else {
      requestLeave(() => {
        clearAlerts();
        navigate('/live', { state: { focus: 'unconfirmed' } });
      });
    }
  }

  function onFocus(event: FocusEvent<HTMLElement>) {
    // 알림으로 들어오기 직전 포커스 위치를 기억해 닫은 뒤 돌려준다.
    const previous = event.relatedTarget as HTMLElement | null;
    if (previous && !event.currentTarget.contains(previous)) returnFocus.current = previous;
  }

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === 'Escape') { event.stopPropagation(); close(); }
  }

  // 카드는 화면 오른쪽 아래에 떠 있다. 키보드로 옮긴 포커스가 카드 밑에 있으면 카드 위로 보이게 올린다(WCAG 2.4.11).
  const cardRef = useRef<HTMLElement>(null);
  const open = items.length > 0;
  useEffect(() => {
    if (!open) return;
    function reveal(event: Event) {
      const card = cardRef.current;
      // 본문 안의 링크·버튼만 다룬다. 빈 곳을 누르면 본문(main) 전체가 포커스를 받는데, 이때 올리면 화면이 맨 아래로 튄다.
      const main = document.getElementById('main-content');
      if (!(event.target instanceof HTMLElement) || !card || event.target === main || !main?.contains(event.target)) return;
      const box = event.target.getBoundingClientRect();
      const cover = card.getBoundingClientRect();
      const hidden = box.right > cover.left && cover.right > box.left && box.bottom > cover.top && cover.bottom > box.top;
      if (hidden) window.scrollBy(0, box.bottom - cover.top + 16);
    }
    document.addEventListener('focusin', reveal);
    return () => document.removeEventListener('focusin', reveal);
  }, [open]);

  const single = items.length === 1 ? items[0] : null;
  const device = single ? findDevice(devices, single.deviceId) : undefined;
  const byDevice = Object.entries(items.reduce<Record<string, number>>((acc, item) => ({ ...acc, [item.deviceName]: (acc[item.deviceName] ?? 0) + 1 }), {}));
  const late = pending.some(alert => alert.late && alert.id === single?.id);
  const title = single ? (late ? '앞서 촬영한 약포지에 확인이 필요합니다' : '확인이 필요한 약포지가 촬영됐습니다') : `새로 확인할 약포지가 ${items.length}건 있습니다`;
  const announcement = !items.length ? '' : single
    ? `${title}. ${single.deviceName} ${single.sequenceNo} ${resultLabel(single)}`
    : `${title}. ${byDevice.map(([name, count]) => `${name} ${count}건`).join(', ')}`;

  return (
    <aside className="alert-layer" aria-label="이상 알림">
      <div className="sr-only" role="status" aria-live="assertive" data-testid="alert-announcement">{announcement}</div>
      {items.length > 0 && (
        <section ref={cardRef} className="alert-popup" aria-labelledby="alert-popup-title" onFocus={onFocus} onKeyDown={onKeyDown} data-testid="alert-popup">
          <div className="alert-popup-head">
            <h2 id="alert-popup-title">{title}</h2>
            {!soundOn && <span className="muted small">알림음 꺼짐</span>}
          </div>
          {single ? (
            <div className="alert-popup-body">
              {device && canShowImage(single, device)
                ? <MaskedImage item={single} device={device} size="small" />
                : <p className="alert-no-image" data-testid="alert-no-image">개인정보 보호를 위해 이미지를 표시하지 않습니다.</p>}
              <p className="alert-popup-detail">
                <strong>{single.deviceName} · {single.sequenceNo}</strong> · {resultLabel(single)} · {countText(single)} · {formatTime(single.capturedAt)} 촬영
              </p>
            </div>
          ) : (
            <p className="alert-popup-detail">{byDevice.map(([name, count]) => `${name} ${count}건`).join(' · ')} · 약사 판정 전까지 미확인 목록에 남습니다.</p>
          )}
          <div className="alert-popup-actions">
            <Button type="primary" onClick={confirm}>{single ? '약포지 확인' : '미확인 목록 보기'}</Button>
            <Button onClick={close}>닫기</Button>
          </div>
        </section>
      )}
    </aside>
  );
}
