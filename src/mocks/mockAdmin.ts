import { ApiError } from '../lib/api/client';
import type { AdminDevice, AdminOverview } from '../features/admin/types';
import type { DeviceComponents } from '../features/inspections/types';
import { demoDevices, demoNow, toKstIso } from './inspections';
import { getMockAuthSnapshot, pharmacies, requireMockOperator, wait } from './mockAuth';
import { deviceVersions } from './mockDevices';
import { getMockServerDevice } from './mockRealtime';
import { connectionOf } from './mockStore';

// 개발 전용 가상 운영자 서버(S-13). 서버 연동 시 features/admin/api.ts가 이 파일 대신 실제 요청을 쓴다.
// 권한은 여기(서버)가 검사한다: 운영자만 볼 수 있다(403).
// 메디약국 장비는 약국 화면과 같은 가상 장비(mockRealtime)이고, 나머지 약국은 콘솔에서만 쓰는 시연용 값이다.
// 약국 이름과 수치(12곳·24대·끊김 2대)는 Figma S-13의 예시를 따랐다.

const allOk: DeviceComponents = { camera: 'ok', edge: 'ok', server: 'ok' };

interface Seed { id: string; name: string; /** 1호기·2호기에서 정상이 아닌 구성 요소 */ faults?: Partial<Record<1 | 2, { components: Partial<DeviceComponents>; since: string }>> }

const seeds: Seed[] = [
  ...pharmacies.filter(pharmacy => pharmacy.id !== 'ph-medi'),
  { id: 'ph-lux', name: '럭스약국', faults: { 2: { components: { edge: 'disconnected' }, since: '2026-11-25T14:30:00+09:00' } } },
  { id: 'ph-hanbit', name: '한빛약국', faults: { 1: { components: { server: 'disconnected' }, since: '2026-11-24T17:20:00+09:00' } } },
  { id: 'ph-saebom', name: '새봄약국' },
  { id: 'ph-gaon', name: '가온약국' },
  { id: 'ph-dream', name: '드림약국' },
  { id: 'ph-haneul', name: '하늘약국' },
  { id: 'ph-pureun', name: '푸른약국' },
  { id: 'ph-saem', name: '샘약국' },
  { id: 'ph-byeol', name: '별빛약국' },
  { id: 'ph-dawon', name: '다원약국' },
];

const staticDevices: AdminDevice[] = seeds.flatMap(({ id, name, faults }) => ([1, 2] as const).map(no => {
  const fault = faults?.[no];
  const components = { ...allOk, ...fault?.components };
  return {
    id: `${id}-${no}`,
    name: `${no}호기`,
    pharmacy: { id, name },
    connection: connectionOf(components),
    components,
    maskingStatus: 'ok',
    offlineSince: fault?.since ?? null,
    softwareVersion: '1.4.2',
    modelVersion: 'pouch-count 2026.11',
  };
}));

/** 약국 화면과 함께 쓰는 메디약국 장비의 지금 상태 */
function mediDevices(): AdminDevice[] {
  const medi = pharmacies.find(pharmacy => pharmacy.id === 'ph-medi')!;
  return demoDevices.map(device => {
    const { components, masking, offlineSince } = getMockServerDevice(device.id as 'device-1' | 'device-2');
    const { softwareVersion, modelVersion } = deviceVersions[device.id];
    return {
      id: device.id, name: device.name, pharmacy: medi, connection: connectionOf(components), components: { ...components },
      maskingStatus: masking, offlineSince, softwareVersion, modelVersion,
    };
  });
}

let failAdmin = false;
const listeners = new Set<() => void>();
export function subscribeMockAdmin(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }
export function getMockAdminFail() { return failAdmin; }
/** 개발용: 전체 약국 장비 요청을 서버 오류(500)로 실패시킨다. */
export function setMockAdminFail(on: boolean) { failAdmin = on; listeners.forEach(listener => listener()); }

export async function getOverview(): Promise<AdminOverview> {
  if (!navigator.onLine) throw new ApiError('network', null);
  await wait(getMockAuthSnapshot().dev.delayMs);
  requireMockOperator();
  if (failAdmin) throw new ApiError('server', 500);
  return { generatedAt: toKstIso(demoNow()), devices: [...mediDevices(), ...staticDevices] };
}
