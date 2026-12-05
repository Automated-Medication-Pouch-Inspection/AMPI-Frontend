import { Button, Input } from 'antd';
import type { InputRef } from 'antd';
import { useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { usePageTitle } from '../../../hooks/usePageTitle';
import { ApiError } from '../../../lib/api/client';
import { requestPasswordReset } from '../api';
import { validateEmail } from '../authRules';
import { FormField } from '../../../components/form/FormField';

// S-01R 비밀번호 재설정 요청(V1-102). 계정이 있든 없든 같은 안내를 보여 준다(계정 존재 여부를 드러내지 않음).
export function PasswordResetRequestPage() {
  usePageTitle('비밀번호 재설정');
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const emailRef = useRef<InputRef>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    const found = validateEmail(email);
    setError(found?.message ?? null);
    setFormError(null);
    if (found) { emailRef.current?.focus(); return; }
    setPending(true);
    let target = resultRef;
    try {
      await requestPasswordReset(email.trim());
      setSentTo(email.trim());
    } catch (cause) {
      target = errorRef;
      setFormError(cause instanceof ApiError && cause.kind === 'network'
        ? '네트워크 연결이 끊겨 요청하지 못했습니다. 연결을 확인한 뒤 다시 시도하세요.'
        : '서버 오류로 요청하지 못했습니다. 잠시 후 다시 시도하세요.');
    } finally {
      setPending(false);
      requestAnimationFrame(() => target.current?.focus());
    }
  }

  return (
    <>
      <h1>비밀번호 재설정</h1>
      <div ref={resultRef} tabIndex={-1} role="status" className="save-error-region">
        {sentTo && (
          <div className="notice-inline" data-testid="reset-sent">
            <strong>재설정 메일을 보냈습니다</strong>
            <p>{sentTo}이(가) 등록된 계정이면 비밀번호 재설정 링크가 담긴 메일이 갑니다. 메일이 오지 않으면 주소를 확인하거나 관리약사에게 문의하세요.</p>
          </div>
        )}
      </div>
      <div ref={errorRef} tabIndex={-1} role="alert" className="save-error-region">
        {formError && <div className="save-error"><strong>재설정 메일을 보내지 못했습니다</strong><span>{formError}</span></div>}
      </div>
      {!sentTo && (
        <>
          <p className="muted">계정 이메일을 입력하면 비밀번호를 새로 정하는 링크를 보내 드립니다.</p>
          <form className="form-stack" noValidate onSubmit={event => void handleSubmit(event)} aria-label="비밀번호 재설정 메일 요청">
            <FormField id="reset-email" label="이메일" error={error ?? undefined}>
              {describedBy => (
                <Input
                  id="reset-email"
                  ref={emailRef}
                  type="email"
                  name="email"
                  autoComplete="username"
                  inputMode="email"
                  spellCheck={false}
                  autoCapitalize="none"
                  placeholder="예: name@pharmacy.kr…"
                  value={email}
                  status={error ? 'error' : undefined}
                  aria-invalid={Boolean(error)}
                  aria-describedby={describedBy}
                  readOnly={pending}
                  onChange={event => { setEmail(event.target.value); setError(null); }}
                />
              )}
            </FormField>
            <Button type="primary" htmlType="submit" size="large" block loading={pending} aria-disabled={pending}>
              {pending ? '보내는 중…' : '재설정 메일 받기'}
            </Button>
          </form>
        </>
      )}
      <p className="auth-links"><Link to="/login">로그인으로 돌아가기</Link></p>
    </>
  );
}
