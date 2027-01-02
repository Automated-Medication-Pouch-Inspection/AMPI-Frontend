import { Button, Input } from 'antd';
import type { InputRef } from 'antd';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { usePageTitle } from '../../../hooks/usePageTitle';
import { ApiError } from '../../../lib/api/client';
import { serverMode } from '../../../lib/api/mode';
import { login, logout, signedInSinceLogout } from '../api';
import { landingPath, loginErrorMessage, signOutMessage, validateLogin, type AuthField as FieldName, type AuthFieldError } from '../authRules';
import { FormField } from '../../../components/form/FormField';
import { PasswordInput } from '../../../components/form/PasswordInput';
import { SessionLoading } from '../components/RouteGuards';
import { StillSignedIn } from '../components/StillSignedIn';
import { clearSession, loadSession, setLogoutFailed, setSession, useAuth } from '../sessionStore';
import { useSignOut, type LoginState } from '../useSignOut';

/** 로그인을 누른 횟수. 이 화면을 떠났다 돌아와 다음 사람이 로그인했는지 본다. */
let submits = 0;

// S-01 로그인(V1-101). 로그인 버튼은 항상 활성(D-002와 같은 기준), 오류는 칸 옆에 표시하고 첫 오류 칸으로 포커스를 옮긴다.
export function LoginPage() {
  usePageTitle('로그인');
  const auth = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const signOut = useSignOut();
  const state = (location.state ?? {}) as LoginState;
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<AuthFieldError[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  /** 로그인하는 중에 비밀번호 재설정을 눌렀는지. 이유를 알린다. */
  const [resetBlocked, setResetBlocked] = useState(false);
  const [retryingLogout, setRetryingLogout] = useState(false);
  const emailRef = useRef<InputRef>(null);
  const passwordRef = useRef<InputRef>(null);
  const formErrorRef = useRef<HTMLDivElement>(null);
  const logoutFailed = auth.status === 'anonymous' && Boolean(auth.logoutFailed);
  /** 로그인한 뒤 뒤로 가기로 돌아와 아직 남아 있는 로그인 */
  const leftover = auth.status === 'authenticated' && state.entered && !pending ? auth : null;
  const leftRef = useRef(false);
  useEffect(() => { void loadSession(); }, []);
  useEffect(() => { leftRef.current = false; return () => { leftRef.current = true; }; }, []);
  // 잠자기에서 깬 직후처럼 끊긴 동안 로그아웃하지 못했으면, 연결됐을 때 스스로 다시 시도한다(공용 PC에 로그인이 남지 않게).
  // 로그인을 보내는 중이면 하지 않는다. 늦게 닿은 로그아웃이 새 로그인을 끝낼 수 있다.
  useEffect(() => {
    if (!logoutFailed || pending) return;
    const retry = () => void retryLogout();
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  });

  useEffect(() => {
    // 다른 탭에서 다른 사람이 로그인했다.
    if (leftover?.expired) endLeftover();
    // 로그인이 끝난 뒤 돌아왔다. 표시를 지워, 다른 탭에서 로그인한 뒤 새로고침해도 그 로그인을 끝내려 하지 않게 한다.
    if (auth.status === 'anonymous' && state.entered) navigate('/login', { replace: true });
  });

  if (auth.status === 'loading') return <SessionLoading />;
  // 이미 로그인했으면 로그인 화면을 건너뛴다(약국을 아직 고르지 않았으면 RequirePharmacy가 S-02로 보낸다).
  if (auth.status === 'authenticated' && !pending && !leftover) return <Navigate to={landingPath(auth.session, state.from)} replace />;

  const errorFor = (field: FieldName) => errors.find(error => error.field === field)?.message;
  const focus = (field: FieldName) => (field === 'email' ? emailRef : passwordRef).current?.focus();

  /** 남아 있던 로그인을 끝낸다. 이미 만료됐으면 서버에 보내지 않는다. 보내면 그사이 다른 탭에서 새로 한 로그인이 끝난다. */
  function endLeftover(refocus = false) {
    if (!leftover) return;
    if (leftover.expired) clearSession({ reason: 'logged-out' });
    else signOut('logged-out');
    navigate('/login', { replace: true, state: { reason: 'logged-out' } satisfies LoginState });
    if (refocus) focus('email');
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    const found = validateLogin(email, password);
    setErrors(found);
    setFormError(null);
    if (found.length) { focus(found[0].field); return; }
    endLeftover();
    setPending(true);
    const submit = ++submits;
    try {
      const session = await login({ email: email.trim(), password });
      // 답을 기다리다 나간 사이 다음 사람이 로그인을 눌렀다. 앞사람의 로그인은 쓰지 않고 끝낸다. 다음 로그인은 이 로그아웃을 기다린다(api.ts).
      if (submit !== submits) { logout().catch(() => setLogoutFailed(!signedInSinceLogout())); return; }
      // 뒤로 가기로 이 화면을 떠났어도 서버에는 로그인이 됐다. 로그인은 반영하고, 보고 있는 화면은 옮기지 않는다.
      setSession(session);
      if (leftRef.current) return;
      const returnPath = landingPath(session, state.from);
      // 로그인 화면을 방문 기록에 남겨, 들어간 화면에서 뒤로 가면 돌아오게 한다. 돌아갈 주소와 안내는 이번에 썼으므로 지운다.
      navigate('/login', { replace: true, state: { entered: true } satisfies LoginState });
      // 약국이 여러 곳이면 S-02를 거쳐 돌아간다. 운영자는 약국을 고르지 않는다.
      if (session.pharmacy || session.user.role === 'operator') navigate(returnPath);
      else navigate('/select-pharmacy', { state: { from: returnPath } satisfies LoginState });
    } catch (cause) {
      setPending(false);
      setResetBlocked(false);
      setPassword('');
      setFormError(loginErrorMessage(cause instanceof ApiError ? cause.kind : 'server'));
      requestAnimationFrame(() => formErrorRef.current?.focus());
    }
  }

  /** byButton: 성공하면 누른 버튼이 사라지므로 키보드 위치를 이메일 칸으로 옮긴다. 스스로 다시 시도할 때는 옮기지 않는다. */
  async function retryLogout(byButton = false) {
    if (retryingLogout || pending) return;
    setRetryingLogout(true);
    try {
      // 잠든 탭에는 새 로그인 소식이 늦게 올 수 있어, 보내기 직전에 한 번 더 본다.
      if (!signedInSinceLogout()) await logout();
      setLogoutFailed(false);
      if (byButton) focus('email');
    } catch {
      // 안내를 그대로 둔다. 다시 누를 수 있다.
    } finally {
      setRetryingLogout(false);
    }
  }

  return (
    <>
      <h1>로그인</h1>
      <p className="muted">약국에서 받은 계정의 이메일과 비밀번호를 입력하세요.</p>
      <div role="status" className="auth-status">
        {leftover && !leftover.expired && <StillSignedIn name={leftover.session.user.name} onEnd={endLeftover} />}
        {logoutFailed && (
          <div className="notice-inline warning" data-testid="logout-failed">
            <strong>서버에서 로그아웃하지 못했습니다</strong>
            <p>이 브라우저에 로그인이 남아 있어 새로고침하면 다시 로그인된 화면이 열릴 수 있습니다. 자리를 비우기 전에 다시 시도하세요.</p>
            <Button loading={retryingLogout} aria-disabled={retryingLogout || pending} onClick={() => void retryLogout(true)}>로그아웃 다시 시도</Button>
          </div>
        )}
        {state.reason && !logoutFailed && !formError && <p className="notice-inline" data-testid="login-reason">{signOutMessage(state.reason)}</p>}
      </div>
      <div ref={formErrorRef} tabIndex={-1} role="alert" className="save-error-region">
        {formError && <div className="save-error" data-testid="login-error"><strong>로그인하지 못했습니다</strong><span>{formError}</span></div>}
      </div>
      <form className="form-stack" noValidate onSubmit={event => void handleSubmit(event)} aria-label="로그인">
        <FormField id="login-email" label="이메일" error={errorFor('email')}>
          {describedBy => (
            <Input
              id="login-email"
              ref={emailRef}
              type="email"
              name="email"
              autoComplete="username"
              inputMode="email"
              spellCheck={false}
              autoCapitalize="none"
              placeholder="예: name@pharmacy.kr…"
              value={email}
              status={errorFor('email') ? 'error' : undefined}
              aria-invalid={Boolean(errorFor('email'))}
              aria-describedby={describedBy}
              readOnly={pending}
              onChange={event => { setEmail(event.target.value); setErrors(current => current.filter(error => error.field !== 'email')); }}
            />
          )}
        </FormField>
        <FormField id="login-password" label="비밀번호" error={errorFor('password')}>
          {describedBy => (
            <PasswordInput
              id="login-password"
              ref={passwordRef}
              name="password"
              autoComplete="current-password"
              value={password}
              invalid={Boolean(errorFor('password'))}
              describedBy={describedBy}
              readOnly={pending}
              onChange={event => { setPassword(event.target.value); setErrors(current => current.filter(error => error.field !== 'password')); }}
            />
          )}
        </FormField>
        <Button type="primary" htmlType="submit" size="large" block loading={pending} aria-disabled={pending}>
          {pending ? '로그인 중…' : '로그인'}
        </Button>
      </form>
      <div role="status" className="auth-status">
        {resetBlocked && <p className="notice-inline" data-testid="login-busy">로그인을 확인하는 중이라 옮길 수 없습니다. 잠시 기다리세요.</p>}
      </div>
      <p className="auth-links">
        <Link to="/password-reset" aria-disabled={pending || undefined} onClick={event => { if (pending) { event.preventDefault(); setResetBlocked(true); } else endLeftover(); }}>비밀번호를 잊으셨나요?</Link>
      </p>
      {/* 회원가입은 없다. 계정은 관리약사의 이메일 초대로만 만든다(V1-106). 약국의 첫 관리약사 발급은 회의 안건 37. */}
      <p className="auth-signup-note muted small" data-testid="login-signup-note">
        {serverMode
          ? '계정이 없나요? 계정 초대 기능은 준비 중입니다. 서비스 담당자에게 문의하세요.'
          : '계정이 없나요? 약국의 관리약사에게 초대를 요청하세요. 초대 메일의 링크에서 비밀번호를 정하면 바로 로그인할 수 있습니다.'}
      </p>
    </>
  );
}
