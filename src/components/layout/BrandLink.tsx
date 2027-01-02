import { createPath, Link, useLocation } from 'react-router-dom';
import { homePath } from '../../features/auth/authRules';
import { useSession } from '../../features/auth/sessionStore';

/**
 * 상단의 AMPI. 누르면 처음 화면으로 간다(약사는 실시간 검수, 운영자는 운영자 콘솔, 로그인하기 전에는 로그인).
 * 이미 그 화면이면 움직이지 않는다. 로그인 화면의 안내와 로그인한 뒤 돌아갈 주소(location.state)를 잃지 않게 한다.
 */
export function BrandLink({ className = 'brand' }: { className?: string }) {
  const home = homePath(useSession());
  const here = createPath(useLocation()) === home;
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
