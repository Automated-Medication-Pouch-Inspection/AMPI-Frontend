import type { Location } from 'react-router-dom';
import { safeReturnPath } from '../auth/authRules';

// 설정 진입·복귀(초안 "< 이전 화면"). 설정을 연 화면의 주소와 그 화면의 진입 정보를 함께 넘겨, 돌아가도 필터·복귀 위치가 유지된다.

interface SettingsEntry { from?: string; fromState?: unknown }

const inSettings = (pathname: string) => pathname === '/settings' || pathname.startsWith('/settings/');

/** 설정으로 가는 링크에 넣을 state. 이미 설정 안이면 처음 들어온 화면을 그대로 유지한다. */
export function settingsEntry(location: Location): unknown {
  if (inSettings(location.pathname)) return location.state;
  return { from: `${location.pathname}${location.search}`, fromState: location.state } satisfies SettingsEntry;
}

/** 복귀 링크. 진입 정보가 없으면(직접 접속) 실시간 검수로 간다(D-004와 같은 기준). */
export function settingsReturn(state: unknown): { to: string; state?: unknown; label: string } {
  const entry = state as SettingsEntry | null;
  if (typeof entry?.from !== 'string' || inSettings(entry.from.split(/[?#]/)[0])) return { to: '/live', label: '실시간 검수로' };
  return { to: safeReturnPath(entry.from), state: entry.fromState, label: '이전 화면으로' };
}
