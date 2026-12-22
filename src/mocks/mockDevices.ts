import { ApiError } from '../lib/api/client';
import type { DeviceInfo } from '../features/devices/types';
import { demoDevices, demoInspections } from './inspections';
import { getMockAuthSnapshot, requireMockUser, wait } from './mockAuth';

// 개발 전용 가상 장비 정보 서버(S-06). 서버 연동 시 features/devices/api.ts가 이 파일 대신 실제 요청을 쓴다.
// 버전·등록일 값은 시연용 임시값이다.

export const deviceVersions: Record<string, Pick<DeviceInfo, 'softwareVersion' | 'modelVersion' | 'registeredAt'>> = {
  'device-1': { softwareVersion: '1.4.2', modelVersion: 'pouch-count 2026.11', registeredAt: '2026-09-01' },
  'device-2': { softwareVersion: '1.4.2', modelVersion: 'pouch-count 2026.10', registeredAt: '2026-10-15' },
};

let failDevices = false;
const listeners = new Set<() => void>();
export function subscribeMockDevices(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }
export function getMockDevicesFail() { return failDevices; }
/** 개발용: 장비 정보 요청을 서버 오류(500)로 실패시킨다. */
export function setMockDevicesFail(on: boolean) { failDevices = on; listeners.forEach(listener => listener()); }

function lastCaptured(deviceId: string) {
  const times = demoInspections.filter(item => item.deviceId === deviceId).map(item => item.capturedAt).sort();
  return times[times.length - 1] ?? null;
}

function infoOf(deviceId: string): DeviceInfo {
  return { id: deviceId, ...deviceVersions[deviceId], lastCapturedAt: lastCaptured(deviceId) };
}

async function call() {
  if (!navigator.onLine) throw new ApiError('network', null);
  await wait(getMockAuthSnapshot().dev.delayMs);
  requireMockUser();
  if (failDevices) throw new ApiError('server', 500);
}

export async function listDevices(): Promise<DeviceInfo[]> {
  await call();
  return demoDevices.map(device => infoOf(device.id));
}

export async function getDevice(deviceId: string): Promise<DeviceInfo> {
  await call();
  if (!deviceVersions[deviceId]) throw new ApiError('not-found', 404);
  return infoOf(deviceId);
}
