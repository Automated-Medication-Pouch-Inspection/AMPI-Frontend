import type { FeedCounts, FeedEvent, FeedPage, FeedSnapshot, UnconfirmedPage } from './feedResponse';
import { isUnconfirmed } from './inspectionRules';
import type { RealtimeLinkStatus } from './realtimeEvents';
import type { Device, DeviceOutage, Inspection, InspectionCounts, InspectionId } from './types';

// 서버 모드의 실시간 검수 데이터(메모리). 스냅샷으로 채우고 이벤트로만 바꾼다. 서버에 묻는 일은 feedPolling.ts가 한다.
// 건수는 화면이 가진 약포지로 세지 않는다. 서버는 최근 촬영과 미확인 목록의 일부만 보내므로 세면 실제보다 적다.

/** 새 검수 결과를 받지 못하는 이유. 브라우저 끊김과 서버 문제를 구분해 안내한다. */
export type FeedProblem = 'offline' | 'network' | 'server' | 'format' | 'forbidden' | 'expired';

/** 실시간 검수 화면·상단바·알림이 함께 쓰는 데이터. 가상 데이터 모드도 같은 모양으로 맞춘다(useInspectionStore.ts). */
export interface LiveData {
  /** 아직 한 번도 받지 못했으면 null. 0건과 구분한다. */
  counts: { total: InspectionCounts; devices: Record<string, InspectionCounts> } | null;
  devices: Device[];
  /** 화면이 가진 약포지(최근 촬영 + 받은 미확인). 전체가 아닐 수 있다. */
  inspections: Inspection[];
  /** 이 시각부터의 촬영은 빠짐없이 가지고 있다. null이면 전부 가지고 있다. */
  completeSince: string | null;
  /** 아직 받지 않은 이전 미확인이 있는지 */
  hasMoreUnconfirmed: boolean;
  outages: DeviceOutage[];
  /** lastEventAt: 화면 값이 어느 시각 기준인지. 서버 모드에서는 마지막으로 서버의 답을 받은 시각이다. */
  realtime: { link: RealtimeLinkStatus; lastEventAt: string | null; problem: FeedProblem | null };
}

/** 새로 미확인이 된 약포지(D-021). late: 촬영 직후가 아니라 뒤늦게 알게 된 건. */
export interface NewUnconfirmed { id: InspectionId; late: boolean }

const empty: LiveData = {
  counts: null, devices: [], inspections: [], completeSince: null, hasMoreUnconfirmed: false, outages: [],
  realtime: { link: 'connected', lastEventAt: null, problem: null },
};

let state = empty;
/** 여기까지 반영했다는 순번. 다음 요청의 afterSeq가 된다. */
let cursor = 0;
/** 이전 미확인을 이어서 받을 때 보낼 ID */
let nextUnconfirmedId: string | null = null;
/** 이 시각부터의 미확인은 빠짐없이 가지고 있다. null이면 전부 가지고 있다. */
let unconfirmedSince: string | null = null;
/**
 * 이벤트보다 목록으로 먼저 받은 미확인. 전부터 있던 것인지 방금 이상이 된 것인지 아직 모른다.
 * 이어지는 이벤트에 있으면 방금 이상이 된 것이므로 알리고, 없으면 전부터 있던 것이다(settleListed).
 */
let listedFirst = new Set<InspectionId>();
/** 집계 기준일. 한국 날짜가 바뀌면 다시 받는다. */
let countedDay: string | null = null;
/** 마지막으로 서버의 답을 받은 시각. 연결이 끊겼을 때만 화면에 보인다. */
let syncedAt: string | null = null;

const listeners = new Set<() => void>();
function set(patch: Partial<LiveData>) { state = { ...state, ...patch }; listeners.forEach(listener => listener()); }

export function subscribeFeed(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }
export const getFeed = () => state;
export const getFeedCursor = () => cursor;
export const getNextUnconfirmedId = () => nextUnconfirmedId;
export const getCountedDay = () => countedDay;
export const getListedFirst = () => [...listedFirst];
/** 목록을 받은 뒤에 물은 이벤트를 모두 반영했다. 거기에 없던 것은 전부터 있던 미확인이다. */
export function settleListed(ids: InspectionId[]) { ids.forEach(id => listedFirst.delete(id)); }
/** 화면에 있는 가장 오래된 미확인의 촬영 시각 */
export const getOldestUnconfirmedAt = () => oldest(state.inspections.filter(isUnconfirmed));

/** 약국이 바뀌거나 로그아웃하면 모두 비운다. */
export function resetFeed() {
  cursor = 0;
  nextUnconfirmedId = unconfirmedSince = countedDay = syncedAt = null;
  listedFirst = new Set();
  set(empty);
}

/** 이미 가진 약포지는 그대로 두고 없는 것만 더한다. */
function addMissing(items: Inspection[], more: Inspection[]) {
  const held = new Set(items.map(item => item.id));
  return [...items, ...more.filter(item => !held.has(item.id))];
}

/**
 * 스냅샷으로 통째로 바꾼다. 처음 받는 것이면 이미 있던 미확인이므로 알리지 않는다.
 * 다시 받은 것이면(순번이 어긋남·새 장비 등) 이전 화면과 비교해 그사이 새로 미확인이 된 건만 돌려준다.
 */
export function applySnapshot(snapshot: FeedSnapshot, limit: number): NewUnconfirmed[] {
  // 판정을 저장하는 사이에 만들어진 스냅샷이면 저장 전 내용이 온다. 되돌리면 방금 판정한 건이 새 이상으로 울리므로 더 새로운 판정을 남긴다.
  // 순번이 뒤로 갔으면(서버 데이터 복원) 서버 값을 그대로 쓴다.
  const held = new Map(snapshot.lastSeq < cursor ? [] : state.inspections.map(item => [item.id, item]));
  const inspections = addMissing(snapshot.inspections, snapshot.unconfirmed.items).map(item => {
    const old = held.get(item.id);
    return old && old.version > item.version ? old : item;
  });
  const added = state.counts ? newSince(inspections) : [];
  // 이전 미확인은 스냅샷보다 조금 뒤에 이어서 받는다(feedPolling.ts). 그사이 이상이 된 것이 섞여 있으면 이벤트로 알게 된다.
  const known = new Set([...state.inspections, ...added].map(item => item.id));
  listedFirst = new Set(state.counts ? inspections.filter(item => isUnconfirmed(item) && !known.has(item.id)).map(item => item.id) : []);
  cursor = snapshot.lastSeq;
  nextUnconfirmedId = snapshot.unconfirmed.nextAfterId;
  unconfirmedSince = nextUnconfirmedId === null ? null : oldest(snapshot.unconfirmed.items);
  countedDay = snapshot.counts.day;
  // 진행 중인 중단은 스냅샷의 장비 상태로 만든다. 그사이 돌아온 장비는 복구로 알린다(정확한 시각을 몰라 지금으로 적는다).
  // 복구된 안내는 약사가 닫을 때까지 남긴다.
  const now = new Date().toISOString();
  const isOffline = (deviceId: string) => snapshot.devices.some(device => device.id === deviceId && device.connection === 'offline');
  const ended = state.outages.filter(outage => outage.endedAt || !isOffline(outage.deviceId)).map(outage => outage.endedAt ? outage : { ...outage, endedAt: now });
  const ongoing = snapshot.devices.filter(device => device.connection === 'offline').map(device => outageOf(device, device.offlineSince ?? now));
  set({
    counts: snapshot.counts,
    devices: snapshot.devices,
    inspections,
    completeSince: snapshot.inspections.length < limit ? null : oldest(snapshot.inspections),
    hasMoreUnconfirmed: nextUnconfirmedId !== null,
    outages: [...ended, ...ongoing],
  });
  return added;
}

function oldest(items: Inspection[]) {
  return items.reduce<string | null>((min, item) => min === null || item.capturedAt < min ? item.capturedAt : min, null);
}

/**
 * 이전 화면과 비교해 새로 미확인이 된 건. 이전 화면이 받지 않은 옛 미확인(목록의 다음 페이지)이
 * 이번에 딸려 온 것은 새로 생긴 것인지 알 수 없으므로 넣지 않는다. 목록과 건수에는 그대로 나온다.
 */
function newSince(items: Inspection[]): NewUnconfirmed[] {
  const before = new Map(state.inspections.map(item => [item.id, item]));
  const everything = state.completeSince === null || unconfirmedSince === null;
  const since = everything ? '' : [state.completeSince!, unconfirmedSince!].sort()[0];
  return items.filter(isUnconfirmed).filter(item => {
    const old = before.get(item.id);
    return old ? !isUnconfirmed(old) : item.capturedAt >= since;
  }).map(({ id }) => ({ id, late: true }));
}

export interface AppliedEvents {
  added: NewUnconfirmed[];
  /** 오늘 건수를 다시 받아야 하는지. 이벤트에는 미확인 건수만 온다. */
  countsChanged: boolean;
  /** 이벤트만으로는 화면을 맞출 수 없어 스냅샷을 다시 받아야 하는지 */
  needsSnapshot: boolean;
}

/** 이벤트를 순번대로 반영하고 순번을 옮긴다. 이미 반영한 순번은 건너뛴다. */
export function applyEvents({ events, nextSeq }: FeedPage): AppliedEvents {
  const result: AppliedEvents = { added: [], countsChanged: false, needsSnapshot: false };
  let next: Pick<LiveData, 'devices' | 'inspections' | 'outages'> = state;
  let unconfirmed = state.counts?.total.unconfirmed ?? 0;
  const fresh = events.filter(event => event.seq > cursor).sort((a, b) => a.seq - b.seq);
  for (const event of fresh) {
    if (event.seq <= cursor) continue;
    cursor = event.seq;
    unconfirmed = event.unconfirmedCount;
    if ('inspection' in event) {
      const { inspection } = event;
      const before = next.inspections.find(item => item.id === inspection.id);
      result.countsChanged = true;
      const listed = listedFirst.delete(inspection.id);
      // 화면에 없던 약포지도 더한다. 버리면 뒤늦게 이상이 된 약포지를 놓친다. 더 새로운 판정을 이미 가졌을 때만 버린다.
      if (!before) next = { ...next, inspections: [...next.inspections, inspection] };
      else if (inspection.version >= before.version) next = { ...next, inspections: next.inspections.map(item => item === before ? inspection : item) };
      else continue;
      if (isUnconfirmed(inspection) && (listed || !(before && isUnconfirmed(before)))) result.added.push({ id: inspection.id, late: event.type !== 'inspection.created' });
      if (!next.devices.some(device => device.id === inspection.deviceId)) result.needsSnapshot = true;
      continue;
    }
    const device = next.devices.find(item => item.id === event.deviceId);
    if (!device) { result.needsSnapshot = true; continue; }
    // 마스킹이 정상으로 돌아오면, 막힌 동안 받은 약포지의 이미지 주소를 다시 받는다. 장비가 다시 연결될 때는 device.status가 먼저 알려 준다.
    const maskingStatus = event.type === 'masking.status' ? event.maskingStatus : event.type === 'device.status' ? event.state.maskingStatus : device.maskingStatus;
    if (maskingStatus === 'ok' && device.maskingStatus !== 'ok') result.needsSnapshot = true;
    next = { ...next, ...applyDeviceEvent(next, device, event) };
  }
  cursor = Math.max(cursor, nextSeq);
  if (!fresh.length) return result;
  // 같은 묶음에서 이미 판정된 건은 알리지 않는다.
  result.added = result.added.filter(({ id }) => next.inspections.some(item => item.id === id && isUnconfirmed(item)));
  set({
    devices: next.devices, inspections: next.inspections, outages: next.outages,
    counts: state.counts && { ...state.counts, total: { ...state.counts.total, unconfirmed } },
  });
  return result;
}

function outageOf(device: Device, startedAt: string): DeviceOutage {
  return { deviceId: device.id, startedAt, endedAt: null, causes: disconnected(device), pausedAtRecovery: false };
}

function disconnected({ components }: Device) {
  return (Object.keys(components) as (keyof Device['components'])[]).filter(key => components[key] === 'disconnected');
}

function applyDeviceEvent({ devices, outages }: Pick<LiveData, 'devices' | 'outages'>, before: Device, event: Exclude<FeedEvent, { inspection: Inspection }>) {
  const after: Device = event.type === 'masking.status' ? { ...before, maskingStatus: event.maskingStatus } : { ...before, ...event.state };
  const isOngoing = (outage: DeviceOutage) => outage.deviceId === before.id && !outage.endedAt;
  if (after.connection === 'offline') {
    outages = outages.some(isOngoing)
      ? outages.map(outage => isOngoing(outage) ? { ...outage, causes: disconnected(after) } : outage)
      : [...outages, outageOf(after, after.offlineSince ?? event.occurredAt)];
  } else {
    outages = outages.map(outage => isOngoing(outage) ? { ...outage, endedAt: event.occurredAt } : outage);
  }
  return { devices: devices.map(device => device === before ? after : device), outages };
}

export function applyCounts(counts: FeedCounts) {
  countedDay = counts.day;
  set({ counts });
}

/**
 * 이 화면에서 저장한 판정을 이벤트보다 먼저 반영한다. 돌아간 화면의 건수·목록·알림이 바로 맞는다.
 * 뒤이어 오는 이벤트(inspection.judged)와 집계가 같은 값으로 다시 맞춘다.
 */
export function applySavedInspection(saved: Inspection, unconfirmed: number) {
  const before = state.inspections.find(item => item.id === saved.id);
  if (before && before.version > saved.version) return;
  const unreadable = before && isUnconfirmed(before) && before.status === 'unreadable' ? 1 : 0;
  set({
    inspections: state.inspections.map(item => item === before ? saved : item),
    counts: state.counts && { ...state.counts, total: { ...state.counts.total, unconfirmed, unconfirmedUnreadable: Math.max(0, state.counts.total.unconfirmedUnreadable - unreadable) } },
  });
}

/** 이전 미확인 한 페이지를 더한다. 새로 보이게 된 건수를 돌려준다. */
export function addUnconfirmedPage(page: UnconfirmedPage) {
  const inspections = addMissing(state.inspections, page.items);
  inspections.slice(state.inspections.length).forEach(item => listedFirst.add(item.id));
  const added = inspections.length - state.inspections.length;
  nextUnconfirmedId = page.nextAfterId;
  unconfirmedSince = nextUnconfirmedId === null ? null : oldest(page.items) ?? unconfirmedSince;
  set({ inspections, hasMoreUnconfirmed: nextUnconfirmedId !== null });
  return added;
}

/** 서버의 답을 모두 반영했다. */
export function markFeedSynced() {
  syncedAt = new Date().toISOString();
  if (state.realtime.link !== 'connected') set({ realtime: empty.realtime });
}

export function markFeedProblem(problem: FeedProblem) {
  if (state.realtime.problem !== problem) set({ realtime: { link: 'reconnecting', lastEventAt: syncedAt, problem } });
}

/** 복구 안내 닫기. 진행 중인 중단은 닫을 수 없다. */
export function dismissFeedOutage(deviceId: string, startedAt: string) {
  set({ outages: state.outages.filter(outage => !(outage.deviceId === deviceId && outage.startedAt === startedAt && outage.endedAt)) });
}
