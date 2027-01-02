import { createPath, Link, useLocation } from 'react-router-dom';
import { homePath } from '../../features/auth/authRules';
import { useSession } from '../../features/auth/sessionStore';

/**
 * 상단의 AMPI. 누르면 처음 화면으로 간다(약사는 실시간 검수, 운영자는 운영자 콘솔, 로그인하기 전에는 로그인).
 * 이미 그 화면이면 움직이지 않는다. 로그인 화면의 안내와 로그인한 뒤 돌아갈 주소(location.state)를 잃지 않게 한다.
 */
export function BrandLink({ className = 'brand' }: { className?: string }) {
  const session = useSession();
  const location = useLocation();
  // 로그인 화면에서는 로그인이 남아 있어도 들어가지 않는다(뒤로 가기로 나온 경우). 들어가는 버튼은 따로 있다(StillSignedIn).
  const home = location.pathname === '/login' ? '/login' : homePath(session);
  const here = createPath(location) === home;
  return (
    <Link
      to={home}
      className={className}
      // 새 탭으로 여는 클릭은 막지 않는다.
      onClick={event => { if (here && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) event.preventDefault(); }}
    >
      <span translate="no">AMPI</span>
      <span className="sr-only"> 처음 화면으로</span>
    </Link>
  );
}
