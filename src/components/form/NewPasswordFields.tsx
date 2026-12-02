import type { InputRef } from 'antd';
import type { RefObject } from 'react';
import { FormField } from './FormField';
import { PasswordInput } from './PasswordInput';

// 새 비밀번호 + 확인 칸. 비밀번호 재설정(S-01R)과 초대 수락(S-09)이 같이 쓴다. 검증은 화면이 한다(authRules).
interface Props {
  password: string;
  confirm: string;
  passwordError?: string;
  confirmError?: string;
  ruleText: string;
  pending: boolean;
  passwordRef: RefObject<InputRef | null>;
  confirmRef: RefObject<InputRef | null>;
  onPasswordChange: (value: string) => void;
  onConfirmChange: (value: string) => void;
}

export function NewPasswordFields({ password, confirm, passwordError, confirmError, ruleText, pending, passwordRef, confirmRef, onPasswordChange, onConfirmChange }: Props) {
  return (
    <>
      <FormField id="new-password" label="새 비밀번호" error={passwordError} help={ruleText}>
        {describedBy => (
          <PasswordInput
            id="new-password"
            ref={passwordRef}
            name="new-password"
            autoComplete="new-password"
            value={password}
            invalid={Boolean(passwordError)}
            describedBy={describedBy}
            readOnly={pending}
            onChange={event => onPasswordChange(event.target.value)}
          />
        )}
      </FormField>
      <FormField id="new-password-confirm" label="새 비밀번호 확인" error={confirmError}>
        {describedBy => (
          <PasswordInput
            id="new-password-confirm"
            ref={confirmRef}
            name="new-password-confirm"
            autoComplete="new-password"
            value={confirm}
            invalid={Boolean(confirmError)}
            describedBy={describedBy}
            readOnly={pending}
            onChange={event => onConfirmChange(event.target.value)}
          />
        )}
      </FormField>
    </>
  );
}
