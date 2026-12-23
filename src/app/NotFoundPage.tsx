import { Result } from 'antd';
import { Link } from 'react-router-dom';
import { usePageTitle } from '../hooks/usePageTitle';

export function NotFoundPage({ home = { to: '/live', label: '실시간 검수' } }: { home?: { to: string; label: string } }) {
  usePageTitle('화면을 찾을 수 없음');
  return (
    <Result
      status="404"
      title={<h1 className="result-title">화면을 찾을 수 없습니다</h1>}
      subTitle={`주소를 확인하거나 ${home.label} 화면으로 이동하세요.`}
      extra={<Link className="button-link primary" to={home.to}>{home.label}로</Link>}
    />
  );
}
