import { ApiError } from '../lib/api/client';
import type { Decision, Device, DeviceComponents, DeviceConnection, DeviceOutage, HistoryPage, HistorySearch, Inspection, InspectionId, Judgment, JudgmentConflict, JudgmentInput, SaveResult } from '../features/inspections/types';
import { isUnconfirmed, needsReview } from '../features/inspections/inspectionRules';
import type { RealtimeEvent, RealtimeLinkStatus } from '../features/inspections/realtimeEvents';
import { requireMockUser } from './mockAuth';
import { DEMO_TODAY, demoArchive, demoDevices, demoInspections, shiftDate } from './inspections';

// 개발 전용 메모리 저장소. 새로고침하면 초기화된다. 서버 연동 시 features/inspections/api.ts가 이 파일 대신 실제 요청을 쓴다.
// 화면이 보는 장비·세션·마스킹 상태와 새 촬영은 실시간 이벤트(applyRealtimeEvent)로만 바뀐다.
// 이벤트를 만드는 가상 서버는 mockRealtime.ts에 있다.

export interface DevOptions {
  /** 저장 응답 지연(ms) */
  saveDelayMs: number;
  /** 저장을 서버 오류로 실패시킨다 */
  failSave: boolean;
  /** 이력 조회 응답 지연(ms) */
  historyDelayMs: number;
  /** 이력 조회를 서버 오류로 실패시킨다 */
  failHistory: boolean;
  /** 다음 저장 요청 직전에 다른 약사(박약사)가 같은 건을 먼저 저장한다(동시 판정 재현). 한 번 쓰면 꺼진다. */
  raceNextSave: boolean;
  /** 다음 저장은 서버에 반영되지만 응답이 끊겨 화면은 네트워크 오류를 받는다(중복 방지 번호 재현). 한 번 쓰면 꺼진다. */
  loseNextSaveResponse: boolean;
  /** 이미 판정된 건의 재판정을 권한 없음(403)으로 거부한다. 서버 권한 검사 재현용. */
  forbidRejudge: boolean;
}

export interface MockState {
  /** 오늘(기준일) 데이터. 실시간 검수·판정이 쓴다. */
  inspections: Inspection[];
  /** 지난 기록(읽기 전용). 이력 조회·상세에서만 쓴다. */
  archive: Inspection[];
  devices: Device[];
  dev: DevOptions;
  /** 서버에 실제로 도달한 저장 요청 수(중복 제출 검증용) */
  saveRequestCount: number;
  /** 장비 연결 중단 구간. 진행 중인 것과 복구된 것(안내를 닫기 전까지)을 모두 담는다. */
  outages: DeviceOutage[];
  realtime: RealtimeState;
}

export interface RealtimeState {
  link: RealtimeLinkStatus;
  /** 마지막으로 받은 이벤트의 순서 번호 */
  lastSeq: number;
  /** 마지막으로 받은 이벤트의 발생 시각. 아직 없으면 null(초기 데이터 기준). */
  lastEventAt: string | null;
}

let dev: DevOptions = { saveDelayMs: 800, failSave: false, historyDelayMs: 600, failHistory: false, raceNextSave: false, loseNextSaveResponse: false, forbidRejudge: false };
let inspections: Inspection[] = demoInspections.map(item => ({ ...item }));
// 지난 기록도 재판정할 수 있으므로(V1-410) 저장소가 사본을 가진다.
let archive: Inspection[] = demoArchive.map(item => ({ ...item }));
let devices: Device[] = demoDevices.map(device => ({ ...device, components: { ...device.components }, session: { ...device.session } }));
let outages: DeviceOutage[] = [];
let realtime: RealtimeState = { link: 'connected', lastSeq: 0, lastEventAt: null };
let saveRequestCount = 0;
const handledKeys = new Map<string, SaveResult>();

let state: MockState = { inspections, archive, devices, dev, saveRequestCount, outages, realtime };
const listeners = new Set<() => void>();

function emit() {
  state = { inspections, archive, devices, dev, saveRequestCount, outages, realtime };
  listeners.forEach(listener => listener());
}

/** 구성 요소 중 하나라도 끊김이면 검수 불가(V1-203). 연결 대기는 검수 중단으로 보지 않는다. */
export function connectionOf(components: DeviceComponents): DeviceConnection {
  const values = Object.values(components);
  if (values.includes('disconnected')) return 'offline';
  if (values.includes('waiting')) return 'connecting';
  return 'online';
}

function disconnectedParts(components: DeviceComponents) {
  return (Object.keys(components) as (keyof DeviceComponents)[]).filter(key => components[key] === 'disconnected');
}

function updateDevice(deviceId: string, update: (device: Device) => Device) {
  devices = devices.map(device => device.id === deviceId ? update(device) : device);
}

/**
 * 실시간 이벤트 반영. 이미 받은 순서 번호는 무시한다(재연결 후 중복 전달 대비).
 * 서버 연동 시에도 이 규칙(seq 비교, occurredAt을 상태 시각으로 사용)은 유지한다.
 */
export function applyRealtimeEvent(event: RealtimeEvent) {
  if (event.seq <= realtime.lastSeq) return;
  realtime = { ...realtime, lastSeq: event.seq, lastEventAt: event.occurredAt };
  switch (event.type) {
    case 'inspection.created':
      if (!inspections.some(item => item.id === event.inspection.id)) inspections = [...inspections, event.inspection];
      break;
    case 'inspection.updated': {
      // 기준이 정해지거나 검수가 끝나 결과가 바뀜. 약사 판정이 아니라서 version이 같아도 반영한다.
      // version이 더 낮으면 이 화면이 이미 가진 판정보다 먼저 만들어진 내용이므로 버린다(저장한 판정이 사라지지 않게).
      const next = event.inspection;
      const updated = (item: Inspection) => item.id === next.id && next.version >= item.version ? next : item;
      // 화면에 없던 약포지면 더한다. 버리면 뒤늦게 이상이 된 약포지를 놓친다.
      if (!findServerInspection(next.id)) inspections = [...inspections, next];
      inspections = inspections.map(updated);
      archive = archive.map(updated);
      break;
    }
    case 'inspection.judged': {
      // 다른 약사의 저장. 이미 더 새로운 판정을 갖고 있으면 무시한다.
      const next = event.inspection;
      const newer = (item: Inspection) => item.id === next.id && next.version > item.version ? next : item;
      inspections = inspections.map(newer);
      archive = archive.map(newer);
      break;
    }
    case 'device.status': {
      const before = devices.find(device => device.id === event.deviceId);
      if (!before) break;
      const components = { ...before.components, ...event.components };
      const connection = connectionOf(components);
      const wasOffline = before.connection === 'offline';
      const isOffline = connection === 'offline';
      if (!wasOffline && isOffline) {
        outages = [...outages, { deviceId: before.id, startedAt: event.occurredAt, endedAt: null, causes: disconnectedParts(components), pausedAtRecovery: false }];
      } else if (wasOffline && isOffline) {
        outages = outages.map(outage => outage.deviceId === before.id && !outage.endedAt ? { ...outage, causes: disconnectedParts(components) } : outage);
      } else if (wasOffline && !isOffline) {
        // 팀 결정 12(임시값): 수동 일시정지 중에 복구되면 세션 상태를 바꾸지 않는다(자동 재개하지 않음).
        outages = outages.map(outage => outage.deviceId === before.id && !outage.endedAt
          ? { ...outage, endedAt: event.occurredAt, pausedAtRecovery: before.session.status === 'paused' }
          : outage);
      }
      updateDevice(before.id, device => ({ ...device, components, connection, offlineSince: isOffline ? (device.offlineSince ?? event.occurredAt) : null }));
      break;
    }
    case 'session.status':
      updateDevice(event.deviceId, device => ({ ...device, sessionNo: event.sessionNo, session: { status: event.status, sessionNo: event.sessionNo, since: event.occurredAt } }));
      break;
    case 'masking.status':
      updateDevice(event.deviceId, device => ({ ...device, maskingStatus: event.status }));
      break;
  }
  emit();
}

export function setRealtimeLink(link: RealtimeLinkStatus) {
  if (realtime.link === link) return;
  realtime = { ...realtime, link };
  emit();
}

/** 복구 안내 닫기. 진행 중인 중단은 닫을 수 없다(장비가 복구되어야 사라진다). */
export function dismissOutage(deviceId: string, startedAt: string) {
  outages = outages.filter(outage => !(outage.deviceId === deviceId && outage.startedAt === startedAt && outage.endedAt));
  emit();
}

export function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function getSnapshot() { return state; }

export function setDevOptions(patch: Partial<DevOptions>) {
  dev = { ...dev, ...patch };
  emit();
}

export function countUnconfirmed(items: Inspection[]) {
  return items.filter(isUnconfirmed).length;
}

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

/** 서버가 가진 검수 건(오늘 + 지난 기록). */
export function findServerInspection(id: InspectionId) {
  return inspections.find(item => item.id === id) ?? archive.find(item => item.id === id);
}

/** 판정 저장 결과(서버 역할). 기존 판정은 judgmentHistory에 쌓고 지우지 않는다(V1-410). */
export function withJudgment(current: Inspection, judgment: Judgment): Inspection {
  return {
    ...current,
    version: current.version + 1,
    judgment,
    judgmentHistory: current.judgment ? [...current.judgmentHistory, current.judgment] : current.judgmentHistory,
  };
}

/** 시연용 다른 약사의 판정. 현재 판정과 반대 결과를 고른다. */
export function otherPharmacistJudgment(current: Inspection, prefer?: Decision): Judgment {
  const decision: Decision = prefer ?? (current.judgment?.decision === 'false-positive' ? 'error' : 'false-positive');
  return decision === 'error'
    ? { decision, errorType: 'missing', memo: '', actionDone: false, judgedBy: '박약사', judgedAt: new Date().toISOString() }
    : { decision, memo: '', judgedBy: '박약사', judgedAt: new Date().toISOString() };
}

function replaceInspection(next: Inspection) {
  inspections = inspections.map(item => item.id === next.id ? next : item);
  archive = archive.map(item => item.id === next.id ? next : item);
}

export async function saveJudgment(id: InspectionId, input: JudgmentInput): Promise<SaveResult> {
  // 브라우저가 오프라인이면 요청이 서버에 닿지 않는다.
  if (!navigator.onLine) throw new ApiError('network', null);
  // 판정자는 서버가 로그인 세션으로 정한다. 세션이 없으면 401.
  const judgedBy = requireMockUser().name;
  const repeated = handledKeys.get(input.idempotencyKey);
  if (repeated) return repeated;
  saveRequestCount += 1;
  emit();
  await wait(dev.saveDelayMs);
  if (!navigator.onLine) throw new ApiError('network', null);
  if (dev.failSave) throw new ApiError('server', 500, 'demo-request');
  let current = findServerInspection(id);
  if (!current) throw new ApiError('not-found', 404);
  if (dev.raceNextSave) {
    // 동시 판정 재현: 이 요청보다 다른 약사의 요청이 먼저 서버에 도착했다.
    dev = { ...dev, raceNextSave: false };
    current = withJudgment(current, otherPharmacistJudgment(current, input.decision === 'error' ? 'false-positive' : 'error'));
    replaceInspection(current);
    emit();
  }
  // 동시 판정(팀 결정 14 임시값): 요청이 본 version과 서버 version이 다르면 먼저 저장된 판정을 인정하고 현재 판정을 돌려준다.
  if (current.version !== input.version) throw new ApiError('conflict', 409, undefined, { current } satisfies JudgmentConflict);
  // 권한은 서버가 검사한다. 화면은 버튼을 숨기지 않고 403을 안내한다.
  if (current.judgment && dev.forbidRejudge) throw new ApiError('forbidden', 403);
  if (!needsReview(current)) throw new ApiError('validation', 422);
  if (input.decision === 'error' && !input.errorType) throw new ApiError('validation', 422);
  const saved = withJudgment(current, {
    decision: input.decision,
    memo: input.memo,
    ...(input.decision === 'error' ? { errorType: input.errorType, actionDone: input.actionDone ?? false } : {}),
    judgedBy,
    judgedAt: new Date().toISOString(),
  });
  replaceInspection(saved);
  const result = { inspection: saved, unconfirmedCount: countUnconfirmed(inspections) };
  handledKeys.set(input.idempotencyKey, result);
  if (dev.loseNextSaveResponse) {
    dev = { ...dev, loseNextSaveResponse: false };
    emit();
    throw new ApiError('network', null);
  }
  emit();
  return result;
}

const periodDays: Record<HistorySearch['period'], { from: number; to: number }> = {
  today: { from: 0, to: 0 },
  yesterday: { from: 1, to: 1 },
  '7d': { from: 6, to: 0 },
  '30d': { from: 29, to: 0 },
};

/** 이력 조회(서버 역할). 필터·기간·최신순 정렬·페이지 나눔을 여기서 한다. */
export async function queryHistory(search: HistorySearch): Promise<HistoryPage> {
  if (!navigator.onLine) throw new ApiError('network', null);
  requireMockUser();
  await wait(dev.historyDelayMs);
  if (!navigator.onLine) throw new ApiError('network', null);
  if (dev.failHistory) throw new ApiError('server', 500, 'demo-request');
  const days = periodDays[search.period];
  const range = { from: shiftDate(DEMO_TODAY, days.from), to: shiftDate(DEMO_TODAY, days.to) };
  const rows = [...archive, ...inspections]
    .filter(item => {
      const date = item.capturedAt.slice(0, 10);
      return date >= range.from && date <= range.to;
    })
    .filter(item => !search.deviceId || item.deviceId === search.deviceId)
    .filter(item => !search.aiResult || item.aiResult === search.aiResult)
    .filter(item => !search.decision || item.judgment?.decision === search.decision)
    .filter(item => !search.errorType || (item.judgment?.decision === 'error' && item.judgment.errorType === search.errorType))
    .filter(item => !search.unconfirmedOnly || isUnconfirmed(item))
    .sort((a, b) => b.capturedAt.localeCompare(a.capturedAt));
  const lastPage = Math.max(1, Math.ceil(rows.length / search.pageSize));
  const page = Math.min(Math.max(1, search.page), lastPage);
  const start = (page - 1) * search.pageSize;
  return { items: rows.slice(start, start + search.pageSize), total: rows.length, page, pageSize: search.pageSize, range };
}
