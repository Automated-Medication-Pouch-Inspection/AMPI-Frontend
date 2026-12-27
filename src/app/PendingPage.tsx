import { Result } from 'antd';
import { Link } from 'react-router-dom';
import { usePageTitle } from '../hooks/usePageTitle';

// 서버 모드에서 아직 쓸 수 없는 화면의 안내. 가상 값을 실제 값으로 오해하지 않도록 화면 대신 보여 준다.

const reasons = {
  /** 서버 API는 있지만 화면을 아직 연결하지 않았다. 데이터가 없다는 뜻으로 읽히지 않게 한다. */
  'not-connected': '아직 서버에 연결하지 않은 화면입니다. 검수한 약포지나 이상이 없다는 뜻이 아닙니다.',
  /** 서버 API가 아직 없다. */
  preparing: '준비 중인 기능입니다. 서버에 이 기능이 생기면 쓸 수 있습니다.',
};

export function PendingPage({ title, reason }: { title: string; reason: keyof typeof reasons }) {
  usePageTitle(title);
  return (
    <div data-testid={`pending-${reason}`}>
      <Result status="info" title={<h1 className="result-title">{title}</h1>} subTitle={reasons[reason]} />
    </div>
  );
}

/** 로그인 전 화면(비밀번호 재설정·초대 수락)의 안내. AuthLayout의 카드 안에 그린다. */
export function PendingAuthPage({ title }: { title: string }) {
  usePageTitle(title);
  return (
    <>
      <h1>{title}</h1>
      <p className="notice-inline" data-testid="pending-preparing">준비 중인 기능입니다. 지금 필요하면 서비스 담당자에게 문의하세요.</p>
      <p className="auth-links"><Link to="/login">로그인으로 돌아가기</Link></p>
    </>
  );
}
