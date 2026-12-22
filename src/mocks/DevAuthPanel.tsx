import { Checkbox, InputNumber } from 'antd';
import { useSyncExternalStore } from 'react';
import { Link } from 'react-router-dom';
import { DEMO_PASSWORD, demoAccounts, getMockAuthSnapshot, setAuthDevOptions, subscribeMockAuth, type MockMail } from './mockAuth';

/** 가상 메일함의 마지막 메일(재설정·초대). 업무 화면의 개발 패널도 같이 쓴다. */
export function MockMailLink({ mail }: { mail: MockMail }) {
  return mail.kind === 'invite'
    ? <span>{mail.to}에 보낸 초대 메일: <Link to={mail.link}>초대 링크 열기</Link></span>
    : <span>{mail.to}에 보낸 재설정 메일: <Link to={mail.link}>재설정 링크 열기</Link></span>;
}

// 개발 전용(import.meta.env.DEV): 로그인 전 화면의 시연 계정과 가상 메일함. 빌드 결과물에는 들어가지 않는다.
export function DevAuthPanel() {
  const { dev, lastMail } = useSyncExternalStore(subscribeMockAuth, getMockAuthSnapshot, getMockAuthSnapshot);
  return (
    <details className="dev-panel auth-dev-panel">
      <summary>개발용 시연 설정</summary>
      <div className="dev-panel-body">
        <p className="muted small">시연 계정(테스트 값, 비밀번호 공통 <code translate="no">{DEMO_PASSWORD}</code>)</p>
        <ul className="dev-accounts">
          {demoAccounts().map(account => (
            <li key={account.email}><code translate="no">{account.email}</code> · {account.name} · {account.operator ? '운영자' : account.inactive ? '비활성 계정' : `소속 약국 ${account.pharmacyCount}곳`}</li>
          ))}
        </ul>
        <p className="muted small">같은 이메일로 5번 틀리면 가상 서버가 429(시도 제한)를 돌려줍니다. 새로고침하면 초기화됩니다.</p>
        <label className="dev-row">
          인증 응답 지연(ms)
          <InputNumber min={0} max={10000} step={100} value={dev.delayMs} onChange={value => setAuthDevOptions({ delayMs: value ?? 0 })} aria-label="인증 응답 지연(밀리초)" />
        </label>
        <Checkbox checked={dev.forbidPharmacy} onChange={event => setAuthDevOptions({ forbidPharmacy: event.target.checked })}>약국 선택을 권한 없음(403)으로 거부</Checkbox>
        <div className="dev-mail" data-testid="dev-mail">
          <strong>가상 메일함</strong>
          {lastMail
            ? <MockMailLink mail={lastMail} />
            : <span className="muted small">보낸 메일이 없습니다.</span>}
        </div>
      </div>
    </details>
  );
}
