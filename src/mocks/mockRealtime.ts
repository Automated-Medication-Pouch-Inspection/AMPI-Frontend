import { useSyncExternalStore } from 'react';
import type { RealtimeEvent, RealtimeEventBody, RealtimeHandlers } from '../features/inspections/realtimeEvents';
import type { AiResult, ComponentStatus, DeviceComponent, DeviceComponents, MaskingStatus, SessionStatus } from '../features/inspections/types';
import { buildCapture, demoDevices, demoInspections, demoNow, toKstIso } from './inspections';
import { connectionOf, findServerInspection, otherPharmacistJudgment, withJudgment } from './mockStore';

// 가상 실시간 이벤트 소스(개발 전용). 서버가 보낼 이벤트를 흉내 낸다.
// - 지연: 이벤트는 eventDelayMs 뒤에 전달된다.
// - 끊김: 브라우저가 오프라인이면 전달하지 않고 쌓아 둔다(링크 상태 reconnecting).
// - 복구: 다시 온라인이 되면 마지막으로 전달한 순서 번호 다음부터 차례로 다시 보낸다(SSE Last-Event-ID 가정, 팀 결정 18 임시값).
// 실제 계약으로 바꿀 때는 features/inspections/realtime.ts의 connectRealtime만 바꾼다.

type DeviceId = 'device-1' | 'device-2';

interface ServerDevice {
  components: DeviceComponents;
  session: { status: SessionStatus; sessionNo: string };
  masking: MaskingStatus;
  /** 검수가 중단된 시각(구성 요소 끊김). 연결돼 있으면 null. */
  offlineSince: string | null;
  nextSeq: number;
}

export interface MockServerState {
  devices: Record<DeviceId, ServerDevice>;
  eventDelayMs: number;
  autoCapture: boolean;
  /** 지금까지 발행한 이벤트 수 */
  publishedSeq: number;
}

function initialDevices(): Record<DeviceId, ServerDevice> {
  const result = {} as Record<DeviceId, ServerDevice>;
  for (const device of demoDevices) {
    const seqs = demoInspections.filter(item => item.deviceId === device.id).map(item => Number(item.sequenceNo.slice(1)));
    result[device.id as DeviceId] = {
      components: { ...device.components },
      session: { status: device.session.status, sessionNo: device.session.sessionNo },
      masking: device.maskingStatus,
      offlineSince: device.offlineSince,
      nextSeq: Math.max(...seqs) + 1,
    };
  }
  return result;
}

let server: MockServerState = { devices: initialDevices(), eventDelayMs: 300, autoCapture: false, publishedSeq: 0 };
const log: RealtimeEvent[] = [];
let captureId = 0;
let autoTimer: ReturnType<typeof setInterval> | null = null;

const serverListeners = new Set<() => void>();
function emitServer() { serverListeners.forEach(listener => listener()); }
function subscribeServer(listener: () => void) { serverListeners.add(listener); return () => { serverListeners.delete(listener); }; }
const getServer = () => server;
/** 운영자 콘솔 가상 서버가 읽는 장비의 현재 상태. */
export function getMockServerDevice(deviceId: DeviceId) { return server.devices[deviceId]; }

/** 개발용 패널이 가상 서버의 실제 상태(화면에 전달되기 전 값)를 볼 때 쓴다. */
export function useMockServer() { return useSyncExternalStore(subscribeServer, getServer, getServer); }

function patchServer(patch: Partial<MockServerState>) { server = { ...server, ...patch }; emitServer(); }
function patchDevice(deviceId: DeviceId, patch: Partial<ServerDevice>) {
  patchServer({ devices: { ...server.devices, [deviceId]: { ...server.devices[deviceId], ...patch } } });
}

// ── 연결(브라우저 한 개) ──────────────────────────────

interface Connection { handlers: RealtimeHandlers; delivered: number }
let connection: Connection | null = null;
/** 화면 저장소까지 전달한 마지막 순서 번호. 연결이 없던 동안(운영자 콘솔·로그인 화면)의 이벤트를 다음 연결에서 이어서 보낸다. */
let deliveredSeq = 0;

function pump(upTo: number) {
  const current = connection;
  if (!current || !navigator.onLine) return;
  for (const event of log) {
    if (event.seq <= current.delivered || event.seq > upTo) continue;
    current.delivered = event.seq;
    deliveredSeq = event.seq;
    current.handlers.onEvent(event);
  }
}

function publish(body: RealtimeEventBody) {
  const event = { ...body, seq: server.publishedSeq + 1, occurredAt: toKstIso(demoNow()) } as RealtimeEvent;
  log.push(event);
  patchServer({ publishedSeq: event.seq });
  setTimeout(() => pump(event.seq), server.eventDelayMs);
}

export function connectMockRealtime(handlers: RealtimeHandlers) {
  // 화면 저장소가 이미 받은 이벤트 다음부터 받는다. 연결이 없던 동안 쌓인 것은 바로 이어서 보낸다.
  const current: Connection = { handlers, delivered: deliveredSeq };
  connection = current;
  const upTo = server.publishedSeq;
  if (upTo > deliveredSeq) setTimeout(() => pump(upTo), server.eventDelayMs);
  const onOffline = () => handlers.onLinkStatus('reconnecting');
  const onOnline = () => {
    // 재연결에도 지연이 있다고 가정한다. 그동안 놓친 이벤트를 순서대로 다시 받는다.
    setTimeout(() => {
      if (connection !== current || !navigator.onLine) return;
      handlers.onLinkStatus('connected');
      pump(server.publishedSeq);
    }, server.eventDelayMs);
  };
  window.addEventListener('offline', onOffline);
  window.addEventListener('online', onOnline);
  handlers.onLinkStatus(navigator.onLine ? 'connected' : 'reconnecting');
  return () => {
    window.removeEventListener('offline', onOffline);
    window.removeEventListener('online', onOnline);
    if (connection === current) connection = null;
  };
}

// ── 시연 조작(개발용 패널) ─────────────────────────────

export function setEventDelay(ms: number) { patchServer({ eventDelayMs: Math.max(0, ms) }); }

export function setComponentStatus(deviceId: DeviceId, component: DeviceComponent, status: ComponentStatus) {
  const device = server.devices[deviceId];
  if (device.components[component] === status) return;
  const components = { ...device.components, [component]: status };
  const offlineSince = connectionOf(components) === 'offline' ? device.offlineSince ?? toKstIso(demoNow()) : null;
  patchDevice(deviceId, { components, offlineSince });
  publish({ type: 'device.status', deviceId, components: { [component]: status } });
}

export function setSessionStatus(deviceId: DeviceId, status: SessionStatus) {
  const device = server.devices[deviceId];
  if (device.session.status === status) return;
  // 촬영 대기는 새 처방(새 세션) 시작으로 본다. 세션 번호가 하나 늘어난다.
  const sessionNo = status === 'waiting-capture'
    ? `#${String(Number(device.session.sessionNo.slice(1)) + 1).padStart(4, '0')}`
    : device.session.sessionNo;
  patchDevice(deviceId, { session: { status, sessionNo } });
  publish({ type: 'session.status', deviceId, status, sessionNo });
}

export function setDeviceMasking(deviceId: DeviceId, status: MaskingStatus) {
  if (server.devices[deviceId].masking === status) return;
  patchDevice(deviceId, { masking: status });
  publish({ type: 'masking.status', deviceId, status });
}

const patterns: Record<DeviceId, number[]> = { 'device-1': [3, 2, 3], 'device-2': [2] };

/** 새 약포지 촬영. 장비가 끊겼거나 일시정지면 촬영하지 않는다. 촬영했으면 검수 ID를 돌려준다. */
export function captureOnDevice(deviceId: DeviceId, ai: AiResult): string | null {
  const device = server.devices[deviceId];
  if (Object.values(device.components).some(status => status !== 'ok' && status !== 'warning')) return null;
  if (device.session.status === 'paused') return null;
  if (device.session.status === 'waiting-capture') setSessionStatus(deviceId, 'inspecting');
  const pattern = patterns[deviceId];
  const expected = pattern[device.nextSeq % pattern.length];
  const detected = ai === 'match' ? expected : ai === 'unreadable' ? null : expected - 1;
  captureId += 1;
  const id = `LIVE-${String(captureId).padStart(4, '0')}`;
  const inspection = buildCapture({
    id, deviceId, seq: device.nextSeq, capturedAt: toKstIso(demoNow()), expected, detected, ai,
    // 장비 마스킹이 정상이 아니면 이미지 마스킹도 실패로 보고 URL을 보내지 않는다(계획 §3-3-5).
    masking: device.masking === 'ok' ? 'ok' : 'failed',
  });
  patchDevice(deviceId, { nextSeq: device.nextSeq + 1 });
  publish({ type: 'inspection.created', inspection });
  return id;
}

/**
 * 다른 약사(박약사)가 다른 PC에서 판정을 저장·변경함. 결과는 inspection.judged 이벤트로 화면에 전달된다.
 * 시연 한계: 이 파일의 다른 상태와 달리 판정은 화면 저장소(mockStore)가 서버 역할을 같이 하므로,
 * 서버에 반영되는 시점도 이벤트가 전달되는 시점(eventDelayMs 뒤)이다.
 */
export function judgeAsOtherPharmacist(id: string): boolean {
  const current = findServerInspection(id);
  if (!current || current.aiResult === 'match') return false;
  publish({ type: 'inspection.judged', inspection: withJudgment(current, otherPharmacistJudgment(current)) });
  return true;
}

export function setAutoCapture(on: boolean) {
  if (autoTimer) clearInterval(autoTimer);
  autoTimer = null;
  if (on) {
    autoTimer = setInterval(() => {
      const deviceId: DeviceId = Math.random() < 0.5 ? 'device-1' : 'device-2';
      const roll = Math.random();
      captureOnDevice(deviceId, roll < 0.85 ? 'match' : roll < 0.95 ? 'suspected' : 'unreadable');
    }, 4000);
  }
  patchServer({ autoCapture: on });
}
