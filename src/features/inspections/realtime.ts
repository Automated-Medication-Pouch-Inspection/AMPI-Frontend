import { connectMockRealtime } from '../../mocks/mockRealtime';
import { applyRealtimeEvent, dismissOutage, setRealtimeLink } from '../../mocks/mockStore';
import type { RealtimeEvent, RealtimeHandlers } from './realtimeEvents';

// 실시간 연결 교체 지점. 서버 계약이 정해지면 이 파일만 바꾼다.
//
// 팀 결정 18(갱신 방식) 임시값: 서버가 이벤트를 밀어 주는 방식(SSE 가정).
// - 근거: V1-308 "새 촬영 결과가 바로 보여야 함". 폴링은 장비 끊김·이상 알림이 주기만큼 늦어진다.
// - 재연결하면 마지막으로 받은 seq 다음부터 다시 받는다(SSE Last-Event-ID). 서버가 이 재전송을 지원해야 한다.
// - 선택지: SSE / WebSocket / 폴링(주기 N초). WebSocket·폴링으로 바뀌어도 아래 함수의 모양은 유지한다.
//
// 실제 연결 예시(계약 확정 후):
//   const source = new EventSource(`${baseUrl}/realtime`, { withCredentials: true });
//   source.onmessage = message => handlers.onEvent(parseEvent(message.data)); // 런타임 검증 필요
//   source.onerror = () => handlers.onLinkStatus('reconnecting');
//   source.onopen = () => handlers.onLinkStatus('connected');
export function connectRealtime(handlers: RealtimeHandlers): () => void {
  return connectMockRealtime(handlers);
}

/** 받은 이벤트를 화면 상태에 반영한다. 지금은 개발용 메모리 저장소를 갱신한다. */
export function receiveRealtimeEvent(event: RealtimeEvent) { applyRealtimeEvent(event); }
export { dismissOutage, setRealtimeLink };
