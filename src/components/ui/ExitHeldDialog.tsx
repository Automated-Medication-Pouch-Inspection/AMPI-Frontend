import { Button, Modal } from 'antd';
import { useRef } from 'react';
import { closeExitHeld, useExitAsked, useExitHeld } from './exitHold';

/** 저장 중에 약국 변경이나 로그아웃을 누르면 왜 안 되는지 알린다. 저장이 끝나면 스스로 닫혀 결과가 보인다. */
export function ExitHeldDialog() {
  const asked = useExitAsked();
  const held = useExitHeld();
  const buttonRef = useRef<HTMLButtonElement>(null);
  return (
    <Modal
      open={asked}
      title="판정을 저장하는 중입니다"
      closable={false}
      onCancel={closeExitHeld}
      // 저장이 끝나 닫힐 때는 화면이 결과 안내로 포커스를 옮긴다. 누른 메뉴로 되돌리지 않는다.
      focusTriggerAfterClose={held}
      afterOpenChange={open => { if (open) buttonRef.current?.focus(); }}
      footer={<Button ref={buttonRef} type="primary" onClick={closeExitHeld}>확인</Button>}
    >
      <p data-testid="exit-held">저장이 끝나야 약국을 바꾸거나 로그아웃할 수 있습니다. 결과가 나오면 이 창이 닫힙니다.</p>
    </Modal>
  );
}
