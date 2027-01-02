import { Button } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { useBlocker, useNavigate } from 'react-router-dom';
import { ExitHeldDialog } from '../../../components/ui/ExitHeldDialog';
import { requestExit } from '../../../components/ui/exitHold';
import { LEAVE_GRACE_MS } from '../authRules';
import { getIdleConfig } from '../idleConfig';
import { lastSharedActivity, leftUnused, shareLeft } from '../tabSync';

/** 지금 화면이 이 탭의 방문 기록에서 몇 번째인지(React Router가 적어 둔 값) */
const historyIndex = () => (window.history.state as { idx?: number } | null)?.idx ?? 0;

/**
 * 로그인한 뒤 뒤로 가기로 로그인 화면에 나왔을 때의 안내. 실수로 눌렀을 수 있어 잠시 로그인을 남겨 두고, 시간이 지나면 로그아웃한다(공용 PC).
 * 다른 탭에서 쓰고 있으면 로그아웃하지 않는다. 그 탭도 쓰지 않으면 자동 로그아웃(IdleLogout)과 같은 시간에 끝낸다.
 */
export function StillSignedIn({ name, onEnd }: { name: string; /** refocus: 키보드 위치가 사라질 버튼에 있었는지 */ onEnd: (refocus: boolean) => void }) {
  const navigate = useNavigate();
  const boxRef = useRef<HTMLDivElement>(null);
  // 새로고침했으면 나온 때부터 이어서 센다.
  const [leftAt] = useState(() => leftUnused(Date.now()) ?? Date.now());
  const [remainingMs, setRemainingMs] = useState(() => leftAt + LEAVE_GRACE_MS - Date.now());
  const [usedElsewhere, setUsedElsewhere] = useState(false);
  const onEndRef = useRef(onEnd);
  useEffect(() => { onEndRef.current = onEnd; }, [onEnd]);

  useEffect(() => {
    shareLeft(leftAt);
    const timer = window.setInterval(() => {
      const now = Date.now();
      // 나온 뒤에 적힌 시각은 다른 탭의 것이다. 이 화면에서는 적지 않는다.
      const usedAt = lastSharedActivity(now);
      const elsewhere = usedAt > leftAt;
      const remaining = (elsewhere ? usedAt + getIdleConfig().timeoutMs : leftAt + LEAVE_GRACE_MS) - now;
      setUsedElsewhere(elsewhere);
      setRemainingMs(remaining);
      if (remaining > 0) return;
      window.clearInterval(timer);
      onEndRef.current(Boolean(boxRef.current?.contains(document.activeElement)));
    }, 500);
    return () => { window.clearInterval(timer); shareLeft(null); };
  }, [leftAt]);

  // 로그인 화면보다 더 뒤로는 가지 않는다. 앞사람이 보던 화면이 지금 로그인으로 열린다.
  const index = useRef(historyIndex());
  const blocker = useBlocker(({ historyAction }) => historyAction === 'POP' && historyIndex() < index.current);
  useEffect(() => { if (blocker.state === 'blocked') blocker.reset(); }, [blocker]);

  const seconds = Math.max(0, Math.ceil(remainingMs / 1000));
  return (
    <div ref={boxRef} className="notice-inline warning" data-testid="still-signed-in">
      <strong>{name}님이 아직 로그인돼 있습니다</strong>
      {usedElsewhere
        ? <p>다른 탭에서 쓰고 있어 자동으로 로그아웃하지 않습니다.</p>
        : <p><span className="idle-countdown" aria-hidden="true">{seconds}초</span><span className="sr-only">잠시</span> 뒤 자동으로 로그아웃됩니다.</p>}
      <div className="row-actions">
        <Button type="primary" onClick={() => navigate(1)}>계속 사용</Button>
        <Button onClick={() => requestExit(() => onEnd(true))}>지금 로그아웃</Button>
      </div>
      <ExitHeldDialog />
    </div>
  );
}
