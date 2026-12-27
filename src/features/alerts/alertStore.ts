import { useSyncExternalStore } from 'react';
import type { InspectionId } from '../inspections/types';
import { playAlertSound } from './alertSound';

// 이상 알림(V1-605·606) 상태. 알림을 닫거나 확인해도 약사 판정·미확인 수는 바뀌지 않는다.
// 알림 방식(V1-801, S-10)은 이 브라우저에만 저장한다(임시값, 회의 안건 12·38). 상단바 스위치와 설정 화면이 같은 값을 쓴다.

const SOUND_KEY = 'medilux.alertSound';
const POPUP_KEY = 'medilux.alertPopup';

function loadSwitch(key: string) {
  try { return localStorage.getItem(key) !== 'off'; } catch { return true; }
}

function saveSwitch(key: string, on: boolean) {
  try { localStorage.setItem(key, on ? 'on' : 'off'); } catch { /* 저장하지 못해도 이번 화면에서는 적용한다 */ }
}

export interface PendingAlert {
  id: InspectionId;
  /** 촬영 직후가 아니라 뒤늦게 확인이 필요해진 약포지. 방금 촬영한 것으로 오해하지 않게 문구를 다르게 한다. */
  late: boolean;
}

export interface AlertState {
  /** 아직 닫지 않은 알림(도착 순서) */
  pending: PendingAlert[];
  soundOn: boolean;
  /** 팝업 알림. 꺼도 미확인 목록·상단 미확인 건수는 그대로다. */
  popupOn: boolean;
  /** 알림음을 낸 횟수(개발용 패널·검증용) */
  soundPlays: number;
}

let state: AlertState = { pending: [], soundOn: loadSwitch(SOUND_KEY), popupOn: loadSwitch(POPUP_KEY), soundPlays: 0 };
let lastSoundAt = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(listener => listener());
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const getState = () => state;

// 같은 브라우저의 다른 탭에서 바꾼 설정도 바로 따라간다(storage 이벤트는 바꾼 탭에는 오지 않는다). key가 null이면 저장소 전체 삭제.
window.addEventListener('storage', event => {
  if (event.key !== null && event.key !== SOUND_KEY && event.key !== POPUP_KEY) return;
  const popupOn = loadSwitch(POPUP_KEY);
  state = { ...state, soundOn: loadSwitch(SOUND_KEY), popupOn, pending: popupOn ? state.pending : [] };
  emit();
});

export function useAlerts() { return useSyncExternalStore(subscribe, getState, getState); }

/**
 * 새로 미확인이 된 약포지 알림. 재연결 후 여러 건이 한꺼번에 와도 소리는 한 번만 낸다.
 * 팝업을 껐으면 쌓아 두지 않는다(다시 켰을 때 지난 알림이 한꺼번에 뜨지 않게). 소리는 따로 낸다.
 */
export function pushAlert(id: InspectionId, { late }: { late: boolean }) {
  if (state.pending.some(alert => alert.id === id)) return;
  const now = Date.now();
  const sound = state.soundOn && now - lastSoundAt > 1000;
  if (sound) { lastSoundAt = now; playAlertSound(); }
  state = { ...state, pending: state.popupOn ? [...state.pending, { id, late }] : state.pending, soundPlays: state.soundPlays + (sound ? 1 : 0) };
  emit();
}

/** 알림 닫기·확인. 팝업만 닫는다. */
export function clearAlerts() {
  state = { ...state, pending: [] };
  emit();
}

export function setAlertSound(on: boolean) {
  saveSwitch(SOUND_KEY, on);
  state = { ...state, soundOn: on };
  emit();
}

/** 팝업을 끄면 떠 있는 팝업도 닫는다. */
export function setAlertPopup(on: boolean) {
  saveSwitch(POPUP_KEY, on);
  state = { ...state, popupOn: on, pending: on ? state.pending : [] };
  emit();
}

/** 설정의 "알림음 들어보기". 알림음이 꺼져 있어도 들려준다. */
export function previewAlertSound() {
  playAlertSound();
  state = { ...state, soundPlays: state.soundPlays + 1 };
  emit();
}
