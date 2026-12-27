import { useSyncExternalStore } from 'react';
import { serverMode } from '../../lib/api/mode';
import { getSnapshot, subscribe, type MockState } from '../../mocks/mockStore';
import { getFeed, subscribeFeed, type LiveData } from './feedStore';
import { isUnconfirmed } from './inspectionRules';
import type { Device, Inspection, InspectionCounts } from './types';

// 검수 데이터 구독. 저장이 끝나면 저장소가 알려 미확인 목록·집계·상단 배지가 같은 값으로 다시 그려진다.
// - useLiveData: 실시간 검수·상단바·알림·판정·이력. 두 모드에서 같은 모양의 값을 준다.
// - useInspectionStore: 가상 저장소. 아직 서버에 연결하지 않은 장비 화면과, 가상 데이터 모드의 판정 화면이 쓴다.

export function useInspectionStore() {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

export function useDevices() { return useInspectionStore().devices; }

let mockSource: MockState | null = null;
let mockLive: LiveData | null = null;

/** 가상 데이터는 화면이 전부 가지고 있으므로 건수도 여기서 센다. */
function getMockLive(): LiveData {
  const source = getSnapshot();
  if (mockLive && mockSource === source) return mockLive;
  const { devices, inspections, outages, realtime } = source;
  mockSource = source;
  mockLive = {
    counts: {
      total: countInspections(inspections),
      devices: Object.fromEntries(devices.map(device => [device.id, countInspections(inspections.filter(item => item.deviceId === device.id))])),
    },
    devices, inspections, outages, completeSince: null, hasMoreUnconfirmed: false,
    realtime: { link: realtime.link, lastEventAt: realtime.lastEventAt, problem: null },
  };
  return mockLive;
}

function countInspections(items: Inspection[]): InspectionCounts {
  const unconfirmed = items.filter(isUnconfirmed);
  return {
    today: items.length,
    todaySuspected: items.filter(item => item.aiResult === 'suspected').length,
    unconfirmed: unconfirmed.length,
    unconfirmedUnreadable: unconfirmed.filter(item => item.status === 'unreadable').length,
  };
}

const subscribeLive = serverMode ? subscribeFeed : subscribe;
const getLive = serverMode ? getFeed : getMockLive;

export function useLiveData() { return useSyncExternalStore(subscribeLive, getLive, getLive); }

export function selectUnconfirmed(items: Inspection[]) {
  return items.filter(isUnconfirmed).sort((a, b) => b.capturedAt.localeCompare(a.capturedAt));
}

/** 장비 기준 촬영 순서(오래된 것 → 최신). since를 넘기면 그 시각부터만 본다(LiveData.completeSince). */
export function selectDeviceTimeline(items: Inspection[], deviceId: string, since: string | null = null) {
  return items
    .filter(item => item.deviceId === deviceId && (since === null || item.capturedAt >= since))
    .sort((a, b) => a.capturedAt.localeCompare(b.capturedAt));
}

export function findDevice(devices: Device[], deviceId: string) {
  return devices.find(device => device.id === deviceId);
}
