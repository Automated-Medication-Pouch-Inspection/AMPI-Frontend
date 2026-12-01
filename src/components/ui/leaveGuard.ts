// 화면 밖(전역 알림 등)에서 이동할 때 저장하지 않은 입력을 지키는 장치.
// S-04처럼 미저장 입력이 있는 화면이 guard를 등록하면, requestLeave가 이동 전에 확인을 받는다.

type Guard = (proceed: () => void) => void;
let guard: Guard | null = null;

export function setLeaveGuard(next: Guard) {
  guard = next;
  return () => { if (guard === next) guard = null; };
}

export function requestLeave(proceed: () => void) {
  if (guard) guard(proceed);
  else proceed();
}
