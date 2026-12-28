import { Button, Modal } from 'antd';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { requestExit } from '../../../components/ui/exitHold';
import { hasUnsavedInput } from '../../../components/ui/leaveGuard';
import { getIdleConfig, subscribeIdleConfig } from '../idleConfig';
import { lastSharedActivity, shareActivity } from '../tabSync';
import { useSignOut } from '../useSignOut';

// 자동 로그아웃(V1-103). 시간은 임시값(authRules.IDLE_TIMEOUT_MS). 끝나기 전에 경고 창을 띄우고 "계속 사용"으로 연장한다(WCAG 2.2.1).
// 저장하지 않은 판정이 있으면 경고 창에 함께 알린다(팀 결정 19). 로그아웃되면 입력은 남지 않는다(보존 여부는 팀 결정).
// 활동 기준은 이 브라우저의 모든 탭에서 한 키보드·마우스·터치 입력이다. 로그인을 탭끼리 함께 쓰므로, 한 탭이라도 쓰고 있으면 로그아웃하지 않는다.

const ACTIVITY_EVENTS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'] as const;

export function IdleLogout() {
  const { timeoutMs, warningMs } = useSyncExternalStore(subscribeIdleConfig, getIdleConfig, getIdleConfig);
  const signOut = useSignOut();
  // 화면 이동마다 signOut이 새로 만들어지므로 ref로 잡아 타이머를 다시 시작하지 않는다.
  const signOutRef = useRef(signOut);
  useEffect(() => { signOutRef.current = signOut; }, [signOut]);
  const lastActivity = useRef(Date.now());
  const warningRef = useRef(false);
  const [remainingMs, setRemainingMs] = useState<number | null>(null);
  const [unsaved, setUnsaved] = useState(false);
  const continueRef = useRef<HTMLButtonElement>(null);
  const markActive = useCallback(() => {
    lastActivity.current = Date.now();
    shareActivity(lastActivity.current);
  }, []);

  useEffect(() => {
    markActive();
    const onActivity = () => { if (!warningRef.current) markActive(); };
    ACTIVITY_EVENTS.forEach(name => window.addEventListener(name, onActivity, { passive: true, capture: true }));
    // 시각 차이로 계산하므로 백그라운드 탭에서 타이머가 늦어져도 시간이 지나면 바로 로그아웃된다.
    const timer = window.setInterval(() => {
      const now = Date.now();
      const idle = now - Math.max(lastActivity.current, lastSharedActivity(now));
      if (idle >= timeoutMs) {
        window.clearInterval(timer);
        warningRef.current = false;
        setRemainingMs(null);
        signOutRef.current('idle');
      } else if (idle >= timeoutMs - warningMs) {
        if (!warningRef.current) setUnsaved(hasUnsavedInput());
        warningRef.current = true;
        setRemainingMs(timeoutMs - idle);
      } else if (warningRef.current) {
        // 다른 탭에서 "계속 사용"을 눌렀다.
        warningRef.current = false;
        setRemainingMs(null);
      }
    }, 500);
    return () => {
      window.clearInterval(timer);
      ACTIVITY_EVENTS.forEach(name => window.removeEventListener(name, onActivity, { capture: true }));
    };
  }, [timeoutMs, warningMs, markActive]);

  function keepUsing() {
    warningRef.current = false;
    markActive();
    setRemainingMs(null);
  }

  const seconds = remainingMs === null ? 0 : Math.ceil(remainingMs / 1000);
  return (
    <Modal
      open={remainingMs !== null}
      title="곧 자동으로 로그아웃됩니다"
      closable={false}
      maskClosable={false}
      keyboard={false}
      afterOpenChange={open => { if (open) continueRef.current?.focus(); }}
      footer={[
        <Button key="logout" onClick={() => { keepUsing(); requestExit(() => signOut('logged-out')); }}>지금 로그아웃</Button>,
        <Button key="continue" ref={continueRef} type="primary" onClick={keepUsing}>계속 사용</Button>,
      ]}
    >
      <div data-testid="idle-warning">
        <p>한동안 사용하지 않아 <strong className="idle-countdown" aria-hidden="true">{seconds}초</strong><span className="sr-only">잠시</span> 뒤 로그아웃됩니다. 계속 쓰려면 "계속 사용"을 누르세요.</p>
        {unsaved && (
          <p className="notice-inline warning" data-testid="idle-unsaved">
            저장하지 않은 판정이 있습니다. 로그아웃되면 입력한 내용이 사라집니다. "계속 사용"을 누른 뒤 판정을 저장하세요.
          </p>
        )}
      </div>
    </Modal>
  );
}
