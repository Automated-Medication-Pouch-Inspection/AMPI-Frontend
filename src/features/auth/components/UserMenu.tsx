import { Dropdown } from 'antd';
import type { MenuProps } from 'antd';
import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { requestExit } from '../../../components/ui/exitHold';
import { requestLeave } from '../../../components/ui/leaveGuard';
import { settingsEntry } from '../../settings/settingsEntry';
import { roleLabel } from '../authRules';
import { useSession } from '../sessionStore';
import { useSignOut, type LoginState } from '../useSignOut';

// 상단바 사용자 메뉴(V1-604): 사용자 정보, 약국 변경(소속이 여러 곳일 때), 계정 관리(관리약사), 설정, 로그아웃.
// 운영자(S-13)는 약국 화면을 쓰지 않으므로 로그아웃만 보인다.
// 저장하지 않은 판정이 있으면 이동 전에 S-04의 확인 창을 거친다(leaveGuard).
// 판정을 저장하는 중에는 약국 변경과 로그아웃을 하지 않고 이유를 알린다(exitHold).
export function UserMenu() {
  const session = useSession();
  const navigate = useNavigate();
  const location = useLocation();
  const signOut = useSignOut();
  const [open, setOpen] = useState(false);
  if (!session) return null;
  const { user, pharmacy, pharmacies } = session;
  const operator = user.role === 'operator';

  const items: MenuProps['items'] = [
    {
      key: 'info',
      type: 'group',
      label: (
        <div className="user-menu-info" data-testid="user-menu-info">
          <strong>{user.name}</strong>
          <span>{user.email}</span>
          <span>{roleLabel(user.role)} · {operator ? '전체 약국' : pharmacy?.name}</span>
        </div>
      ),
    },
    { type: 'divider' },
    ...(pharmacies.length > 1 ? [{ key: 'pharmacy', label: '약국 변경' }] : []),
    // 계정 관리(S-09) 진입. 관리약사에게만 보인다(회의 안건 26 임시값). 권한은 서버가 다시 검사한다(403).
    ...(user.role === 'manager' ? [{ key: 'accounts', label: '계정 관리' }] : []),
    // 설정(S-10·S-12) 진입(D-012). 모든 약사에게 보인다(D-013).
    ...(operator ? [] : [{ key: 'settings', label: '설정' }]),
    { key: 'logout', label: '로그아웃' },
  ];

  const onClick: MenuProps['onClick'] = ({ key }) => {
    // 같은 레이아웃 안에서 이동(계정 관리·설정)해도 메뉴가 닫히게 한다.
    if (key !== 'info') setOpen(false);
    if (key === 'pharmacy') {
      // 돌아올 때 S-04의 진입 정보(복귀 위치)도 그대로 돌려준다.
      const from = `${location.pathname}${location.search}`;
      requestExit(() => requestLeave(() => navigate('/select-pharmacy', { state: { from, fromState: location.state } satisfies LoginState })));
    }
    if (key === 'accounts') requestLeave(() => navigate('/accounts'));
    if (key === 'settings') requestLeave(() => navigate('/settings/notifications', { state: settingsEntry(location) }));
    if (key === 'logout') requestExit(() => requestLeave(() => signOut('logged-out')));
  };

  // 메뉴를 상단바(banner 영역) 안에 그려 화면 읽기 프로그램이 상단바의 일부로 읽게 한다.
  return (
    <span className="user-menu">
      <Dropdown open={open} onOpenChange={setOpen} menu={{ items, onClick }} trigger={['click']} placement="bottomRight" autoFocus getPopupContainer={trigger => trigger.parentElement ?? document.body}>
        <button type="button" className="avatar" aria-label={`사용자 메뉴 · ${user.name}`} data-testid="user-menu">
          {user.name.slice(0, 1)}
        </button>
      </Dropdown>
    </span>
  );
}
