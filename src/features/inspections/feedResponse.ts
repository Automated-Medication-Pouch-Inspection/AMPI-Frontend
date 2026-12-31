import { count, flag, invalid, list, nullable, oneOf, record, text, time } from '../../lib/api/parse';
import type { CameraView, Capture, ComponentStatus, Detection, Device, DeviceConnection, DeviceSession, ErrorType, Inspection, InspectionCounts, InspectionStatus, Judgment, MaskingStatus, RecordedDecision, SessionStatus } from './types';

// 실시간 검수 응답(서버 형식 → 화면 형식). 형식은 AMPI-Backend app/schemas/inspection_feed.py 기준(2026-12-28, 0b1938a).
// 약속과 다른 값이 하나라도 있으면 그 응답 전체를 반영하지 않는다(invalid-response). 일부만 반영하면 빠진 약포지를 모르게 된다.

export interface FeedCounts {
  /** 집계 기준일(YYYY-MM-DD, 한국 시간) */
  day: string;
  /** 약국 전체 */
  total: InspectionCounts;
  /** 장비 ID별 */
  devices: Record<string, InspectionCounts>;
}

export interface UnconfirmedPage {
  items: Inspection[];
  /** 다음 페이지를 받을 때 보낼 ID. 마지막 페이지면 null */
  nextAfterId: string | null;
}

export interface FeedSnapshot {
  lastSeq: number;
  devices: Device[];
  /** 최근 촬영(최신순, 요청한 개수까지) */
  inspections: Inspection[];
  counts: FeedCounts;
  /** 날짜와 상관없이 미확인 최신순 첫 페이지 */
  unconfirmed: UnconfirmedPage;
}

type DeviceState = Pick<Device, 'components' | 'connection' | 'maskingStatus' | 'offlineSince'>;
type SessionState = Pick<Device, 'session' | 'sessionNo' | 'pattern'>;

export type FeedEvent = { seq: number; occurredAt: string; /** 이 변경까지 반영한 약국 전체 미확인 수 */ unconfirmedCount: number } & (
  | { type: 'inspection.created' | 'inspection.updated' | 'inspection.judged'; inspection: Inspection }
  | { type: 'session.status'; deviceId: string; state: SessionState }
  | { type: 'device.status'; deviceId: string; state: DeviceState }
  | { type: 'masking.status'; deviceId: string; maskingStatus: MaskingStatus }
);

export interface FeedPage { events: FeedEvent[]; nextSeq: number; hasMore: boolean }

const maskingStatuses: readonly MaskingStatus[] = ['ok', 'failed', 'unknown'];
const componentStatuses: readonly ComponentStatus[] = ['ok', 'warning', 'disconnected', 'waiting'];
const connections: readonly DeviceConnection[] = ['online', 'offline', 'connecting'];
const decisions: readonly RecordedDecision[] = ['error', 'false-positive', 'unverifiable'];
const errorTypes: readonly ErrorType[] = ['missing', 'extra', 'wrong-drug', 'foreign', 'packaging', 'other'];
const serverSessionStatuses = ['waiting-capture', 'inspecting', 'pattern-missing'] as const;

/** 상태마다 함께 와야 하는 AI 비교 결과. 둘이 어긋나면 어느 쪽이 맞는지 알 수 없으므로 형식 오류로 본다. */
const aiResultOf = { match: 'match', anomaly: 'suspected', unreadable: 'unreadable', learning: null, pattern_unconfirmed: null } as const;
const inspectionStatuses = Object.keys(aiResultOf) as InspectionStatus[];

function ratio(value: unknown): number { return typeof value === 'number' && value >= 0 && value <= 1 ? value : invalid(); }

function toDetection(value: unknown): Detection {
  const box = record(value);
  return { x: ratio(box.x), y: ratio(box.y), width: ratio(box.width), height: ratio(box.height) };
}

function toJudgment(value: unknown): Judgment {
  const judgment = record(value);
  const errorType = nullable(judgment.errorType, type => oneOf(errorTypes, type));
  return {
    decision: oneOf(decisions, judgment.decision),
    ...(errorType && { errorType }),
    memo: text(judgment.memo),
    actionDone: flag(judgment.actionDone),
    judgedBy: text(judgment.judgedBy),
    judgedAt: time(judgment.judgedAt),
  };
}

/** 마스킹이 정상인 이미지의 주소만 남긴다(D-007). 주소는 자기 주소의 경로여야 한다. */
function toImage(value: unknown): Inspection['image'] {
  const image = record(value);
  const maskingStatus = oneOf(maskingStatuses, image.maskingStatus);
  const url = nullable(image.url, text);
  if (url !== null && !/^\/(?![/\\])/.test(url)) return invalid();
  return { url: maskingStatus === 'ok' ? url : null, maskingStatus };
}

const cameraViews: readonly CameraView[] = ['top', 'bottom'];

function toCapture(value: unknown): Capture {
  const capture = record(value);
  return { view: oneOf(cameraViews, capture.view), image: toImage(capture), detectedCount: nullable(capture.detectedCount, count), detections: list(capture.detections, toDetection) };
}

export function toInspection(value: unknown): Inspection {
  const item = record(value);
  const status = oneOf(inspectionStatuses, item.status);
  if (item.aiResult !== aiResultOf[status]) return invalid();
  return {
    id: text(item.id),
    deviceId: text(item.deviceId),
    deviceName: text(item.deviceName),
    sequenceNo: text(item.sequenceNo),
    capturedAt: time(item.capturedAt),
    expectedCount: nullable(item.expectedCount, count),
    detectedCount: nullable(item.detectedCount, count),
    aiResult: aiResultOf[status],
    status,
    detections: list(item.detections, toDetection),
    image: toImage(item.image),
    captures: list(item.images, toCapture),
    countMismatch: nullable(item.unreadableReason, text) === 'camera_count_mismatch',
    judgment: nullable(item.judgment, toJudgment),
    judgmentHistory: list(item.judgmentHistory, toJudgment),
    version: count(item.version),
  };
}

/**
 * 서버의 waiting-capture는 검수가 끝났다는 뜻이고, 진행 중인 검수가 없는 장비는 session이 null이다. 둘 다 idle로 맞춘다.
 * sessionNo는 사람이 읽을 번호가 아니라 긴 ID라서 화면에 쓰지 않는다(안건 S03-5).
 */
function toSessionState(value: unknown): SessionState {
  if (value === null) return { session: { status: 'idle', sessionNo: null, since: null }, sessionNo: null, pattern: null };
  const session = record(value);
  text(session.sessionNo);
  const serverStatus = oneOf(serverSessionStatuses, session.status);
  const status: SessionStatus = serverStatus === 'waiting-capture' ? 'idle' : serverStatus;
  const pattern = nullable(session.pattern, value => list(value, count));
  const state: DeviceSession = { status, sessionNo: null, since: time(session.since) };
  return { session: state, sessionNo: null, pattern: status !== 'idle' && pattern?.length ? pattern.join(' → ') : null };
}

function toDeviceState(value: unknown): DeviceState {
  const status = record(value);
  const components = record(status.components);
  const component = (key: string) => oneOf(componentStatuses, components[key]);
  return {
    components: { camera: component('camera'), edge: component('edge'), server: component('server') },
    connection: oneOf(connections, status.connection),
    maskingStatus: oneOf(maskingStatuses, status.maskingStatus),
    offlineSince: nullable(status.offlineSince, time),
  };
}

function toDevice(value: unknown): Device {
  const device = record(value);
  return { id: text(device.id), name: text(device.name), mode: null, ...toSessionState(device.session), ...toDeviceState(device.status) };
}

function toCounts(value: unknown): InspectionCounts {
  const counts = record(value);
  return {
    today: count(counts.todayCount),
    todaySuspected: count(counts.todaySuspectedCount),
    unconfirmed: count(counts.unconfirmedCount),
    unconfirmedUnreadable: count(counts.unconfirmedUnreadableCount),
  };
}

export function toFeedCounts(value: unknown): FeedCounts {
  const summary = record(value);
  return {
    day: text(summary.day),
    total: toCounts(summary.pharmacy),
    devices: Object.fromEntries(list(summary.devices, item => [text(record(item).deviceId), toCounts(item)] as const)),
  };
}

/** afterId: 요청에 보낸 위치. 다음 위치가 그대로면 같은 페이지를 끝없이 묻게 되므로 읽을 수 없는 응답으로 본다. */
export function toUnconfirmedPage(value: unknown, afterId: string | null = null): UnconfirmedPage {
  const page = record(value);
  const result = { items: list(page.items, toInspection), nextAfterId: nullable(page.nextAfterId, text) };
  if (result.nextAfterId !== null && result.nextAfterId === afterId) return invalid();
  return result;
}

export function toFeedSnapshot(value: unknown): FeedSnapshot {
  const snapshot = record(value);
  return {
    lastSeq: count(snapshot.lastSeq),
    devices: list(snapshot.devices, toDevice),
    inspections: list(snapshot.inspections, toInspection),
    counts: toFeedCounts(snapshot.summary),
    unconfirmed: toUnconfirmedPage(snapshot.unconfirmed),
  };
}

const eventTypes = ['inspection.created', 'inspection.updated', 'inspection.judged', 'session.status', 'device.status', 'masking.status'] as const;

function toFeedEvent(value: unknown): FeedEvent {
  const event = record(value);
  const base = { seq: count(event.seq), occurredAt: time(event.occurredAt), unconfirmedCount: count(event.unconfirmedCount) };
  const type = oneOf(eventTypes, event.type);
  switch (type) {
    case 'session.status': return { ...base, type, deviceId: text(event.deviceId), state: toSessionState(event) };
    case 'device.status': return { ...base, type, deviceId: text(event.deviceId), state: toDeviceState(event.deviceStatus) };
    case 'masking.status': return { ...base, type, deviceId: text(event.deviceId), maskingStatus: oneOf(maskingStatuses, event.status) };
    default: return { ...base, type, inspection: toInspection(event.inspection) };
  }
}

/** afterSeq: 요청에 보낸 순번. 순번이 앞으로 가지 않는데 이어서 받으라고 하면 끝없이 요청하게 되므로 형식 오류로 본다. */
export function toFeedPage(value: unknown, afterSeq: number): FeedPage {
  const page = record(value);
  const result = { events: list(page.events, toFeedEvent), nextSeq: count(page.nextSeq), hasMore: flag(page.hasMore) };
  if (result.nextSeq < afterSeq || (result.hasMore && result.nextSeq === afterSeq)) return invalid();
  return result;
}
