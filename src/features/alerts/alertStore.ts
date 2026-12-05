import { useSyncExternalStore } from 'react';
import type { InspectionId } from '../inspections/types';
import { playAlertSound } from './alertSound';

// 이상 알림(V1-605·606) 상태. 알림을 닫거나 확인해도 약사 판정·미확인 수는 바뀌지 않는다.
// 알림음 설정은 사용자 설정(S-10)이 생기기 전까지 이 브라우저에만 저장한다.

const SOUND_KEY = 'medilux.alertSound';

function loadSound() {
  try { return localStorage.getItem(SOUND_KEY) !== 'off'; } catch { return true; }
}

export interface AlertState {
  /** 아직 닫지 않은 알림의 검수 ID(도착 순서) */
  pending: InspectionId[];
  soundOn: boolean;
  /** 알림음을 낸 횟수(개발용 패널·검증용) */
  soundPlays: number;
}

let state: AlertState = { pending: [], soundOn: loadSound(), soundPlays: 0 };
let lastSoundAt = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(listener => listener());
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const getState = () => state;

export function useAlerts() { return useSyncExternalStore(subscribe, getState, getState); }

/** 새 이상 약포지 알림. 재연결 후 여러 건이 한꺼번에 와도 소리는 한 번만 낸다. */
export function pushAlert(id: InspectionId) {
  if (state.pending.includes(id)) return;
  const now = Date.now();
  const sound = state.soundOn && now - lastSoundAt > 1000;
  if (sound) { lastSoundAt = now; playAlertSound(); }
  state = { ...state, pending: [...state.pending, id], soundPlays: state.soundPlays + (sound ? 1 : 0) };
  emit();
}

/** 알림 닫기·확인. 팝업만 닫는다. */
export function clearAlerts() {
  state = { ...state, pending: [] };
  emit();
}

export function setAlertSound(on: boolean) {
  try { localStorage.setItem(SOUND_KEY, on ? 'on' : 'off'); } catch { /* 저장하지 못해도 이번 화면에서는 적용한다 */ }
  state = { ...state, soundOn: on };
  emit();
}
