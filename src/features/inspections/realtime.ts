import { serverMode } from '../../lib/api/mode';
import { connectMockRealtime } from '../../mocks/mockRealtime';
import { applyRealtimeEvent, dismissOutage as dismissMockOutage, findServerInspection, setRealtimeLink } from '../../mocks/mockStore';
import { dismissFeedOutage } from './feedStore';
import { isUnconfirmed } from './inspectionRules';
import type { RealtimeEvent, RealtimeHandlers } from './realtimeEvents';
import type { InspectionId } from './types';

// 가상 데이터 모드의 실시간 연결. 서버 모드는 feedPolling.ts(서버에 묻기)와 feedStore.ts(반영)를 쓴다.
// 어느 쪽을 쓸지는 app/useRealtimeSync.ts가 고른다. 알림을 울리는 기준(D-021)은 두 모드가 같다.

export function connectRealtime(handlers: RealtimeHandlers): () => void {
  return connectMockRealtime(handlers);
}

/**
 * 받은 이벤트를 화면 상태에 반영하고, 이 이벤트로 새로 미확인이 된 약포지의 ID를 돌려준다(알림을 울릴 순간, D-021).
 * 반영 전후를 비교하므로 촬영 직후든 뒤늦게 바뀌었든 한 번만 나온다. 같은 이벤트가 다시 오거나 이미 미확인이던 건은 null이다.
 * 지금은 개발용 메모리 저장소를 갱신한다.
 */
export function receiveRealtimeEvent(event: RealtimeEvent): InspectionId | null {
  if (!('inspection' in event)) {
    applyRealtimeEvent(event);
    return null;
  }
  const { id } = event.inspection;
  const unconfirmed = () => {
    const item = findServerInspection(id);
    return item !== undefined && isUnconfirmed(item);
  };
  const before = unconfirmed();
  applyRealtimeEvent(event);
  return !before && unconfirmed() ? id : null;
}

/** 장비 복구 안내 닫기 */
export const dismissOutage = serverMode ? dismissFeedOutage : dismissMockOutage;
export { setRealtimeLink };
