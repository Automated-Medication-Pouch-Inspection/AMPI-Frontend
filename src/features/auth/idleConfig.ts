import { IDLE_TIMEOUT_MS, IDLE_WARNING_MS } from './authRules';

// 자동 로그아웃 시간. 기본은 임시값(15분·경고 60초). 개발용 시연 설정에서 줄여 확인할 수 있다.
export interface IdleConfig { timeoutMs: number; warningMs: number }

let config: IdleConfig = { timeoutMs: IDLE_TIMEOUT_MS, warningMs: IDLE_WARNING_MS };
const listeners = new Set<() => void>();

export const getIdleConfig = () => config;
export function subscribeIdleConfig(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }

/** 개발용: 자동 로그아웃 시간을 바꾼다. 경고 시간은 전체 시간보다 짧게 맞춘다. */
export function setIdleConfig(next: IdleConfig) {
  config = { timeoutMs: next.timeoutMs, warningMs: Math.min(next.warningMs, next.timeoutMs) };
  listeners.forEach(listener => listener());
}
