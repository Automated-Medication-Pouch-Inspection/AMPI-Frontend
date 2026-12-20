import { Button, Input, Modal, Radio } from 'antd';
import type { InputRef } from 'antd';
import { useRef, useState, type FormEvent } from 'react';
import { FormField } from '../../../components/form/FormField';
import { ApiError } from '../../../lib/api/client';
import type { UserRole } from '../../auth/types';
import { conflictMessage, failureMessage, validateInvite } from '../accountRules';
import { conflictReason, inviteAccount } from '../api';
import type { Account } from '../types';

interface Props {
  open: boolean;
  pharmacyName: string;
  onClose: () => void;
  /** 창이 완전히 닫힌 뒤(antd가 포커스를 연 버튼으로 돌려놓은 뒤). */
  afterClose: () => void;
  /** 초대를 보냈다. 서버가 돌려준 새 목록과 초대한 이메일. */
  onInvited: (rows: Account[], email: string) => void;
}

// 계정 초대 창(V1-106). 이메일과 역할(관리약사/약사)을 고른다. 초대 버튼은 항상 활성, 오류는 칸 옆에(D-002와 같은 기준).
// 열 때마다 새로 그린다(destroyOnHidden): 지난 입력이 남지 않는다.
export function InviteDialog({ open, pharmacyName, onClose, afterClose, onInvited }: Props) {
  return (
    <Modal
      open={open}
      title="계정 초대"
      onCancel={onClose}
      afterClose={afterClose}
      footer={null}
      destroyOnHidden
      maskClosable={false}
      // 창이 열리면 이메일 칸으로 포커스를 옮긴다(antd는 창 틀에 포커스를 둔다).
      afterOpenChange={visible => { if (visible) document.getElementById('invite-email')?.focus(); }}
    >
      <InviteForm pharmacyName={pharmacyName} onClose={onClose} onInvited={onInvited} />
    </Modal>
  );
}

function InviteForm({ pharmacyName, onClose, onInvited }: Omit<Props, 'open' | 'afterClose'>) {
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<UserRole>('pharmacist');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const emailRef = useRef<InputRef>(null);
  const formErrorRef = useRef<HTMLDivElement>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    const invalid = validateInvite({ email, role });
    setEmailError(invalid?.message ?? null);
    setFormError(null);
    if (invalid) { emailRef.current?.focus(); return; }
    setPending(true);
    try {
      const rows = await inviteAccount({ email: email.trim(), role });
      onInvited(rows, email.trim().toLowerCase());
    } catch (cause) {
      setPending(false);
      const reason = conflictReason(cause);
      if (reason) { setEmailError(conflictMessage(reason)); emailRef.current?.focus(); return; }
      if (cause instanceof ApiError && cause.kind === 'validation') { setEmailError('이메일 형식을 확인하세요. 예: name@pharmacy.kr'); emailRef.current?.focus(); return; }
      setFormError(failureMessage(cause instanceof ApiError ? cause.kind : 'server', '초대하지'));
      requestAnimationFrame(() => formErrorRef.current?.focus());
    }
  }

  return (
    <>
      <p className="muted">{pharmacyName}에 초대할 사람의 이메일로 초대 링크를 보냅니다. 받은 사람이 이름과 비밀번호를 정하면 계정이 활성화됩니다. 링크는 7일 동안 쓸 수 있습니다.</p>
      <div ref={formErrorRef} tabIndex={-1} role="alert" className="save-error-region">
        {formError && <div className="save-error"><strong>초대하지 못했습니다</strong><span>{formError}</span></div>}
      </div>
      <form className="form-stack" noValidate onSubmit={event => void handleSubmit(event)} aria-label="계정 초대">
        <FormField id="invite-email" label="이메일" error={emailError ?? undefined}>
          {describedBy => (
            <Input
              id="invite-email"
              ref={emailRef}
              type="email"
              name="email"
              autoComplete="off"
              inputMode="email"
              spellCheck={false}
              autoCapitalize="none"
              placeholder="예: name@pharmacy.kr…"
              value={email}
              status={emailError ? 'error' : undefined}
              aria-invalid={Boolean(emailError)}
              aria-describedby={describedBy}
              readOnly={pending}
              onChange={event => { setEmail(event.target.value); setEmailError(null); }}
            />
          )}
        </FormField>
        <fieldset className="field">
          <legend>역할</legend>
          <Radio.Group value={role} onChange={event => setRole(event.target.value as UserRole)} disabled={pending} aria-describedby="invite-role-help">
            <Radio value="pharmacist">약사</Radio>
            <Radio value="manager">관리약사</Radio>
          </Radio.Group>
          <p id="invite-role-help" className="muted small field-help">관리약사는 이 약국의 계정을 초대·역할 변경·비활성화할 수 있습니다.</p>
        </fieldset>
        <div className="dialog-actions">
          <Button onClick={onClose}>취소</Button>
          <Button type="primary" htmlType="submit" loading={pending} aria-disabled={pending}>{pending ? '보내는 중…' : '초대 보내기'}</Button>
        </div>
      </form>
    </>
  );
}
