import { Dropdown } from 'antd';
import type { MenuProps } from 'antd';
import { useLocation, useNavigate } from 'react-router-dom';
import { requestLeave } from '../../../components/ui/leaveGuard';
import { roleLabel } from '../authRules';
import { useSession } from '../sessionStore';
import { useSignOut, type LoginState } from '../useSignOut';

// 상단바 사용자 메뉴(V1-604): 사용자 정보, 약국 변경(소속이 여러 곳일 때), 로그아웃.
// 저장하지 않은 판정이 있으면 이동 전에 S-04의 확인 창을 거친다(leaveGuard).
export function UserMenu() {
  const session = useSession();
  const navigate = useNavigate();
  const location = useLocation();
  const signOut = useSignOut();
  if (!session) return null;
  const { user, pharmacy, pharmacies } = session;

  const items: MenuProps['items'] = [
    {
      key: 'info',
      type: 'group',
      label: (
        <div className="user-menu-info" data-testid="user-menu-info">
          <strong>{user.name}</strong>
          <span>{user.email}</span>
          <span>{roleLabel(user.role)} · {pharmacy?.name}</span>
        </div>
      ),
    },
    { type: 'divider' },
    ...(pharmacies.length > 1 ? [{ key: 'pharmacy', label: '약국 변경' }] : []),
    { key: 'logout', label: '로그아웃' },
  ];

  const onClick: MenuProps['onClick'] = ({ key }) => {
    if (key === 'pharmacy') {
      // 돌아올 때 S-04의 진입 정보(복귀 위치)도 그대로 돌려준다.
      const from = `${location.pathname}${location.search}`;
      requestLeave(() => navigate('/select-pharmacy', { state: { from, fromState: location.state } satisfies LoginState }));
    }
    if (key === 'logout') requestLeave(() => signOut('logged-out'));
  };

  // 메뉴를 상단바(banner 영역) 안에 그려 화면 읽기 프로그램이 상단바의 일부로 읽게 한다.
  return (
    <span className="user-menu">
      <Dropdown menu={{ items, onClick }} trigger={['click']} placement="bottomRight" autoFocus getPopupContainer={trigger => trigger.parentElement ?? document.body}>
        <button type="button" className="avatar" aria-label={`사용자 메뉴 · ${user.name}`} data-testid="user-menu">
          {user.name.slice(0, 1)}
        </button>
      </Dropdown>
    </span>
  );
}
