import { Button, Result, Spin } from 'antd';
import type { InputRef } from 'antd';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { usePageTitle } from '../../../hooks/usePageTitle';
import { ApiError } from '../../../lib/api/client';
import { checkResetToken, resetPassword } from '../api';
import { PASSWORD_RULE_TEXT, validateNewPassword, type AuthField as FieldName, type AuthFieldError } from '../authRules';
import { AuthField } from '../components/AuthField';
import { PasswordInput } from '../components/PasswordInput';
import { clearSession } from '../sessionStore';
import type { LoginState } from '../useSignOut';

type LinkStatus = 'checking' | 'valid' | 'invalid' | 'error';

// S-01R 새 비밀번호 설정(V1-102). 메일 링크의 token으로 연다. 만료·사용된 링크는 다시 요청하게 안내한다.
export function PasswordResetPage() {
  usePageTitle('새 비밀번호 설정');
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const navigate = useNavigate();
  const [linkStatus, setLinkStatus] = useState<LinkStatus>(token ? 'checking' : 'invalid');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<AuthFieldError[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const passwordRef = useRef<InputRef>(null);
  const confirmRef = useRef<InputRef>(null);
  const formErrorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!token) return;
    let active = true;
    checkResetToken(token)
      .then(() => { if (active) setLinkStatus('valid'); })
      .catch((cause: unknown) => { if (active) setLinkStatus(cause instanceof ApiError && cause.kind === 'not-found' ? 'invalid' : 'error'); });
    return () => { active = false; };
  }, [token]);

  if (linkStatus === 'checking') return <div className="auth-loading" role="status"><Spin /><span>링크를 확인하는 중…</span></div>;
  if (linkStatus !== 'valid') {
    return (
      <Result
        status="warning"
        title={<h1 className="result-title">{linkStatus === 'invalid' ? '링크가 만료됐거나 이미 사용됐습니다' : '링크를 확인하지 못했습니다'}</h1>}
        subTitle={linkStatus === 'invalid' ? '비밀번호 재설정 메일을 다시 요청하세요.' : '네트워크 연결을 확인한 뒤 메일의 링크를 다시 여세요.'}
        extra={<Link className="button-link primary" to="/password-reset">재설정 메일 다시 받기</Link>}
      />
    );
  }

  const errorFor = (field: FieldName) => errors.find(error => error.field === field)?.message;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    const found = validateNewPassword(password, confirm);
    setErrors(found);
    setFormError(null);
    if (found.length) { (found[0].field === 'passwordConfirm' ? confirmRef : passwordRef).current?.focus(); return; }
    setPending(true);
    try {
      await resetPassword(token, password);
      // 비밀번호를 바꾸면 서버가 기존 세션을 끝낸다. 이 탭의 세션도 지운다.
      // 이 탭이 로그인 상태였어도 로그인 화면에 같은 안내가 보이도록 이동 state를 함께 넘긴다.
      navigate('/login', { replace: true, state: { reason: 'password-changed' } satisfies LoginState });
      clearSession({ reason: 'password-changed' });
    } catch (cause) {
      setPending(false);
      if (cause instanceof ApiError && cause.kind === 'not-found') { setLinkStatus('invalid'); return; }
      setFormError(cause instanceof ApiError && cause.kind === 'validation'
        ? `비밀번호 규칙에 맞지 않습니다. ${PASSWORD_RULE_TEXT}`
        : cause instanceof ApiError && cause.kind === 'network'
          ? '네트워크 연결이 끊겨 바꾸지 못했습니다. 연결을 확인한 뒤 다시 시도하세요.'
          : '서버 오류로 바꾸지 못했습니다. 잠시 후 다시 시도하세요.');
      requestAnimationFrame(() => formErrorRef.current?.focus());
    }
  }

  return (
    <>
      <h1>새 비밀번호 설정</h1>
      <p className="muted">새 비밀번호를 정하면 로그인된 다른 화면에서도 로그아웃됩니다.</p>
      <div ref={formErrorRef} tabIndex={-1} role="alert" className="save-error-region">
        {formError && <div className="save-error"><strong>비밀번호를 바꾸지 못했습니다</strong><span>{formError}</span></div>}
      </div>
      <form className="form-stack" noValidate onSubmit={event => void handleSubmit(event)} aria-label="새 비밀번호 설정">
        {/* 비밀번호 관리자가 어느 계정의 비밀번호인지 알 수 있게 하는 숨은 칸은 서버가 이메일을 주면 추가한다. */}
        <AuthField id="new-password" label="새 비밀번호" error={errorFor('password')} help={PASSWORD_RULE_TEXT}>
          {describedBy => (
            <PasswordInput
              id="new-password"
              ref={passwordRef}
              name="new-password"
              autoComplete="new-password"
              value={password}
              invalid={Boolean(errorFor('password'))}
              describedBy={describedBy}
              readOnly={pending}
              onChange={event => { setPassword(event.target.value); setErrors(current => current.filter(error => error.field !== 'password')); }}
            />
          )}
        </AuthField>
        <AuthField id="new-password-confirm" label="새 비밀번호 확인" error={errorFor('passwordConfirm')}>
          {describedBy => (
            <PasswordInput
              id="new-password-confirm"
              ref={confirmRef}
              name="new-password-confirm"
              autoComplete="new-password"
              value={confirm}
              invalid={Boolean(errorFor('passwordConfirm'))}
              describedBy={describedBy}
              readOnly={pending}
              onChange={event => { setConfirm(event.target.value); setErrors(current => current.filter(error => error.field !== 'passwordConfirm')); }}
            />
          )}
        </AuthField>
        <Button type="primary" htmlType="submit" size="large" block loading={pending} aria-disabled={pending}>
          {pending ? '바꾸는 중…' : '비밀번호 바꾸기'}
        </Button>
      </form>
      <p className="auth-links"><Link to="/login">로그인으로 돌아가기</Link></p>
    </>
  );
}
