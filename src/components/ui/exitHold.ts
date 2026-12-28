import { useSyncExternalStore } from 'react';

// 저장이 끝날 때까지 약국 변경과 직접 로그아웃을 미루는 장치. 둘 다 진행 중인 요청을 끊어, 저장됐는지 알릴 수 없게 된다.
// 저장하던 화면을 떠난 뒤에도 유지해야 해서 화면이 아니라 여기에 둔다. 자동 로그아웃은 막지 않는다(공용 PC에 로그인이 남지 않게).

let holds = 0;
/** 미루는 동안 약국 변경이나 로그아웃을 눌렀는지. 이유를 알리는 창(ExitHeldDialog)을 띄운다. */
let asked = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(listener => listener());
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

/** 저장을 시작할 때 부르고, 결과를 알린 뒤 돌려준 함수를 한 번 부른다. 저장 요청에는 제한 시간이 있어 계속 막히지 않는다. */
export function holdExit() {
  holds += 1;
  emit();
  return () => {
    holds -= 1;
    if (!holds) asked = false;
    emit();
  };
}

/** 약국 변경이나 로그아웃을 요청한다. 저장 중이면 하지 않고 이유를 알린다. */
export function requestExit(proceed: () => void) {
  if (!holds) { proceed(); return; }
  asked = true;
  emit();
}

export function closeExitHeld() { asked = false; emit(); }
export const useExitHeld = () => useSyncExternalStore(subscribe, () => holds > 0);
export const useExitAsked = () => useSyncExternalStore(subscribe, () => asked);
