import { Button, Input, Result, Spin } from 'antd';
import type { InputRef } from 'antd';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { FormField } from '../../../components/form/FormField';
import { NewPasswordFields } from '../../../components/form/NewPasswordFields';
import { usePageTitle } from '../../../hooks/usePageTitle';
import { ApiError } from '../../../lib/api/client';
import { PASSWORD_RULE_TEXT, roleLabel, validateNewPassword } from '../../auth/authRules';
import { loadSession, useAuth } from '../../auth/sessionStore';
import type { LoginState } from '../../auth/useSignOut';
import { NAME_MAX, validateName } from '../accountRules';
import { acceptInvite, checkInvite } from '../api';
import type { Invitation } from '../types';

type Field = 'name' | 'password' | 'passwordConfirm';
type LinkState = { status: 'checking' } | { status: 'valid'; invitation: Invitation } | { status: 'invalid' } | { status: 'error' } | { status: 'done' };

// 초대 수락(S-09, V1-106): 메일의 초대 링크로 연다. 이름과 비밀번호를 정하면 계정이 활성화된다.
// 비밀번호 칸·규칙은 비밀번호 재설정(S-01R)과 같다. 만료·취소·사용된 링크는 관리약사에게 다시 요청하게 안내한다.
export function InviteAcceptPage() {
  usePageTitle('초대 수락');
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const navigate = useNavigate();
  const auth = useAuth();
  const [link, setLink] = useState<LinkState>(token ? { status: 'checking' } : { status: 'invalid' });
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const nameRef = useRef<InputRef>(null);
  const passwordRef = useRef<InputRef>(null);
  const confirmRef = useRef<InputRef>(null);
  const formErrorRef = useRef<HTMLDivElement>(null);

  // 이 브라우저에 로그인된 계정이 있는지(수락 뒤 안내가 달라진다).
  useEffect(() => { void loadSession(); }, []);

  useEffect(() => {
    if (!token) return;
    let active = true;
    checkInvite(token)
      .then(invitation => { if (active) setLink({ status: 'valid', invitation }); })
      .catch((cause: unknown) => { if (active) setLink(cause instanceof ApiError && cause.kind === 'not-found' ? { status: 'invalid' } : { status: 'error' }); });
    return () => { active = false; };
  }, [token]);

  if (link.status === 'checking') return <div className="auth-loading" role="status"><Spin /><span>초대 링크를 확인하는 중…</span></div>;
  if (link.status === 'done') {
    // 이 브라우저에 다른 계정이 로그인돼 있으면 로그인 화면이 바로 업무 화면으로 넘어가므로 여기서 안내한다.
    return (
      <Result
        status="success"
        title={<h1 className="result-title">계정을 만들었습니다</h1>}
        subTitle="지금 로그인된 계정에서 로그아웃한 뒤 새 계정으로 로그인하세요."
        extra={<Link className="button-link primary" to="/live">업무 화면으로</Link>}
      />
    );
  }
  if (link.status !== 'valid') {
    return (
      <Result
        status="warning"
        title={<h1 className="result-title">{link.status === 'invalid' ? '초대 링크가 만료됐거나 이미 사용됐습니다' : '초대 링크를 확인하지 못했습니다'}</h1>}
        subTitle={link.status === 'invalid'
          ? '초대한 약국의 관리약사에게 초대를 다시 보내 달라고 요청하세요. 이미 계정을 만들었다면 로그인하세요.'
          : '네트워크 연결을 확인한 뒤 메일의 링크를 다시 여세요.'}
        extra={<Link className="button-link primary" to="/login">로그인 화면으로</Link>}
      />
    );
  }

  const { invitation } = link;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    const nameError = validateName(name);
    const passwordErrors = validateNewPassword(password, confirm);
    const found: Partial<Record<Field, string>> = {};
    if (nameError) found.name = nameError;
    for (const error of passwordErrors) found[error.field === 'passwordConfirm' ? 'passwordConfirm' : 'password'] = error.message;
    setErrors(found);
    setFormError(null);
    const first = (['name', 'password', 'passwordConfirm'] as const).find(field => found[field]);
    if (first) { ({ name: nameRef, password: passwordRef, passwordConfirm: confirmRef })[first].current?.focus(); return; }
    setPending(true);
    try {
      await acceptInvite(token, { name: name.trim(), password });
      if (auth.status === 'authenticated') { setLink({ status: 'done' }); return; }
      navigate('/login', { replace: true, state: { reason: 'invite-accepted' } satisfies LoginState });
    } catch (cause) {
      setPending(false);
      if (cause instanceof ApiError && cause.kind === 'not-found') { setLink({ status: 'invalid' }); return; }
      setFormError(cause instanceof ApiError && cause.kind === 'validation'
        ? `이름과 비밀번호를 확인하세요. ${PASSWORD_RULE_TEXT}`
        : cause instanceof ApiError && cause.kind === 'network'
          ? '네트워크 연결이 끊겨 계정을 만들지 못했습니다. 연결을 확인한 뒤 다시 시도하세요.'
          : '서버 오류로 계정을 만들지 못했습니다. 잠시 후 다시 시도하세요.');
      requestAnimationFrame(() => formErrorRef.current?.focus());
    }
  }

  const clear = (field: Field) => setErrors(current => ({ ...current, [field]: undefined }));

  return (
    <>
      <h1>초대 수락</h1>
      <p className="muted" data-testid="invite-summary">
        <strong className="invite-pharmacy">{invitation.pharmacyName}</strong>에서 {roleLabel(invitation.role)}로 초대했습니다. 이름과 비밀번호를 정하면 계정이 활성화됩니다.
      </p>
      <div ref={formErrorRef} tabIndex={-1} role="alert" className="save-error-region">
        {formError && <div className="save-error"><strong>계정을 만들지 못했습니다</strong><span>{formError}</span></div>}
      </div>
      <form className="form-stack" noValidate onSubmit={event => void handleSubmit(event)} aria-label="초대 수락">
        <FormField id="invite-email" label="이메일" help="초대받은 이메일입니다. 로그인할 때 씁니다.">
          {describedBy => (
            <Input id="invite-email" type="email" name="email" autoComplete="username" value={invitation.email} readOnly aria-describedby={describedBy} translate="no" />
          )}
        </FormField>
        <FormField id="invite-name" label="이름" error={errors.name} help="판정 기록에 판정자로 남습니다.">
          {describedBy => (
            <Input
              id="invite-name"
              ref={nameRef}
              name="name"
              autoComplete="name"
              maxLength={NAME_MAX}
              placeholder="예: 김약사…"
              value={name}
              status={errors.name ? 'error' : undefined}
              aria-invalid={Boolean(errors.name)}
              aria-describedby={describedBy}
              readOnly={pending}
              onChange={event => { setName(event.target.value); clear('name'); }}
            />
          )}
        </FormField>
        <NewPasswordFields
          password={password}
          confirm={confirm}
          passwordError={errors.password}
          confirmError={errors.passwordConfirm}
          ruleText={PASSWORD_RULE_TEXT}
          pending={pending}
          passwordRef={passwordRef}
          confirmRef={confirmRef}
          onPasswordChange={value => { setPassword(value); clear('password'); }}
          onConfirmChange={value => { setConfirm(value); clear('passwordConfirm'); }}
        />
        <Button type="primary" htmlType="submit" size="large" block loading={pending} aria-disabled={pending}>
          {pending ? '계정을 만드는 중…' : '계정 만들기'}
        </Button>
      </form>
      <p className="auth-links"><Link to="/login">이미 계정이 있으면 로그인</Link></p>
    </>
  );
}
