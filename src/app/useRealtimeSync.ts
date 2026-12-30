import { useEffect } from 'react';
import { showNotice } from '../components/ui/noticeStore';
import { clearAlerts, pushAlert } from '../features/alerts/alertStore';
import { fetchSession } from '../features/auth/api';
import { getAuthState, isMine, markExpired, setSession, subscribeAuth, useAuth } from '../features/auth/sessionStore';
import { connectFeed } from '../features/inspections/feedPolling';
import { markFeedProblem, resetFeed } from '../features/inspections/feedStore';
import { connectRealtime, receiveRealtimeEvent, setRealtimeLink } from '../features/inspections/realtime';
import { serverMode } from '../lib/api/mode';

// 앱 전체에서 실시간 연결을 하나만 연다. 받은 이벤트는 화면 상태에 반영하고, 새로 미확인이 된 약포지는 알림으로 올린다.

const currentPharmacy = () => {
  const auth = getAuthState();
  return auth.status === 'authenticated' ? auth.session.pharmacy : null;
};

// 서버 모드: 약국이 바뀌거나 로그아웃하면 화면이 다시 그려지기 전에 이전 약국의 데이터와 알림을 비운다.
let owner: string | null = null;
if (serverMode) {
  subscribeAuth(() => {
    const next = currentPharmacy()?.id ?? null;
    if (next === owner) return;
    owner = next;
    resetFeed();
    clearAlerts();
  });
}

/** 서버가 이 약국을 볼 수 없다고 하면 세션을 다시 확인한다. 선택한 약국은 로그인에 저장돼 있어 다른 탭에서 바꾸면 이 탭에도 적용된다. */
async function recheckPharmacy(signal: AbortSignal) {
  const session = await fetchSession();
  if (signal.aborted) return;
  if (!isMine(session)) { markExpired(); return; }
  const before = currentPharmacy()?.id;
  setSession(session);
  if (session.pharmacy && session.pharmacy.id !== before) {
    showNotice(`다른 탭에서 약국을 바꿔 이 화면도 ${session.pharmacy.name}(으)로 바뀌었습니다.`, window.location.pathname);
  }
}

export function useRealtimeSync() {
  const auth = useAuth();
  // 가상 데이터는 약국·로그인과 상관없이 같다.
  const login = serverMode && auth.status === 'authenticated' ? auth : null;
  const target = login?.session.pharmacy?.id;
  const expired = login?.expired;
  useEffect(() => {
    if (!serverMode) {
      return connectRealtime({
        onEvent: event => {
          const id = receiveRealtimeEvent(event);
          if (id) pushAlert(id, { late: event.type !== 'inspection.created' });
        },
        onLinkStatus: setRealtimeLink,
      });
    }
    if (!target) return;
    // 다른 탭에서 다른 사람이 로그인해 만료됐으면 서버는 그 사람의 로그인으로 계속 답한다. 여기서 멈춘다.
    if (expired) { markFeedProblem('expired'); return; }
    return connectFeed(target, {
      onUnconfirmed: added => added.forEach(({ id, late }) => pushAlert(id, { late })),
      onAccessLost: recheckPharmacy,
    });
  }, [target, expired]);
}
