import { Button, Modal } from 'antd';
import { useRef } from 'react';
import { useAuth } from '../sessionStore';
import { useSignOut } from '../useSignOut';

// 화면을 쓰는 중에 서버가 401(로그인 만료)을 돌려주면 띄운다. 바로 로그인 화면으로 보내지 않아 무엇이 저장되지 않았는지 볼 수 있다.
// 다시 로그인하면 지금 화면으로 돌아온다. 입력 중인 내용은 남지 않는다(팀 결정 19와 같은 기준).
export function SessionExpiredDialog() {
  const auth = useAuth();
  const signOut = useSignOut();
  const open = auth.status === 'authenticated' && auth.expired;
  const buttonRef = useRef<HTMLButtonElement>(null);
  return (
    <Modal
      open={open}
      title="로그인이 만료됐습니다"
      closable={false}
      maskClosable={false}
      keyboard={false}
      afterOpenChange={visible => { if (visible) buttonRef.current?.focus(); }}
      footer={<Button ref={buttonRef} type="primary" onClick={() => signOut('expired')}>다시 로그인</Button>}
    >
      <p data-testid="session-expired">보안을 위해 로그인이 끝났습니다. 다시 로그인하면 이 화면으로 돌아옵니다. 저장하지 않은 입력은 다시 로그인한 뒤 새로 입력해야 합니다.</p>
    </Modal>
  );
}
