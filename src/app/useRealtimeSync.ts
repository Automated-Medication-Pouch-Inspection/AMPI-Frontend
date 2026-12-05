import { useEffect } from 'react';
import { pushAlert } from '../features/alerts/alertStore';
import { connectRealtime, receiveRealtimeEvent, setRealtimeLink } from '../features/inspections/realtime';

// 앱 전체에서 실시간 연결을 하나만 연다. 받은 이벤트는 화면 상태에 반영하고, 이상 약포지는 알림으로 올린다.
export function useRealtimeSync() {
  useEffect(() => connectRealtime({
    onEvent: event => {
      receiveRealtimeEvent(event);
      if (event.type === 'inspection.created' && event.inspection.aiResult !== 'match' && !event.inspection.judgment) {
        pushAlert(event.inspection.id);
      }
    },
    onLinkStatus: setRealtimeLink,
  }), []);
}
