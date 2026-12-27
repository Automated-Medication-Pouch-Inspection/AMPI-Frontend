// 공유 도메인 타입. AI 결과·약사 판정·조치·마스킹은 서로 독립된 상태 축이다(계획 §3-1).

/** 서버가 발급하는 전역 고유 ID(D-001). 프런트는 해석하지 않고 문자열로만 다룬다. */
export type InspectionId = string;

export type AiResult = 'match' | 'suspected' | 'unreadable';
/**
 * 서버가 정하는 약포지 상태(백엔드 PouchStatus와 같은 이름).
 * - learning: 기준 수량을 배우는 중. 아직 비교하지 않았으므로 이상도 정상도 아니다.
 * - pattern_unconfirmed: 기준을 정하지 못한 채 검수가 끝남. 약사 확인이 필요하다.
 * 확인이 필요한지는 inspectionRules.ts의 needsReview·isUnconfirmed로만 판단한다.
 */
export type InspectionStatus = 'learning' | 'match' | 'anomaly' | 'unreadable' | 'pattern_unconfirmed';
/** 화면에서 고를 수 있는 판정. */
export type Decision = 'error' | 'false-positive';
/** 저장된 판정. 서버의 예전 기록에는 확인 불가(unverifiable)도 있다. 새로 고를 수는 없다. */
export type RecordedDecision = Decision | 'unverifiable';
export type ErrorType = 'missing' | 'extra' | 'wrong-drug' | 'foreign' | 'packaging' | 'other';
export type MaskingStatus = 'ok' | 'failed' | 'unknown';
/** 장비 연결(구성 요소에서 계산). 하나라도 끊김이면 offline(V1-203), 연결 대기가 있으면 connecting. */
export type DeviceConnection = 'online' | 'offline' | 'connecting';

/** 장비 구성 요소 상태(계획 §3-1). */
export type ComponentStatus = 'ok' | 'warning' | 'disconnected' | 'waiting';
export type DeviceComponent = 'camera' | 'edge' | 'server';
export type DeviceComponents = Record<DeviceComponent, ComponentStatus>;

/**
 * 검수 세션 상태(V1-303, V1-309~312).
 * idle: 진행 중인 검수가 없음(서버 모드). 새 검수를 시작한 뒤 첫 약포지를 기다리는 waiting-capture와 다르다.
 */
export type SessionStatus = 'idle' | 'inspecting' | 'waiting-capture' | 'pattern-missing' | 'unreadable' | 'paused';

export interface DeviceSession {
  status: SessionStatus;
  /** 화면에 적는 세션 번호. 서버는 아직 주지 않는다(null, 안건 S03-5). */
  sessionNo: string | null;
  /** 현재 세션 상태가 시작된 시각. 모르면 null */
  since: string | null;
}

/** 장비 연결 중단 구간(V1-607·608). 복구되면 endedAt이 채워진다. */
export interface DeviceOutage {
  deviceId: string;
  startedAt: string;
  endedAt: string | null;
  /** 끊긴 구성 요소 */
  causes: DeviceComponent[];
  /** 복구 시 수동 일시정지 상태였는지(팀 결정 12 임시값: 일시정지 유지) */
  pausedAtRecovery: boolean;
}

/** 검출 위치. 이미지 크기에 대한 비율(0~1)이다. */
export interface Detection { x: number; y: number; width: number; height: number }

export interface Judgment {
  decision: RecordedDecision;
  errorType?: ErrorType;
  memo: string;
  actionDone?: boolean;
  judgedBy: string;
  judgedAt: string;
}

/** 약포지를 찍은 카메라. 한 약포지를 위아래에서 찍는다. */
export type CameraView = 'top' | 'bottom';

/** 카메라 한 대의 촬영본. 검출 위치는 이 촬영본에만 맞는다. */
export interface Capture {
  view: CameraView;
  image: Inspection['image'];
  detectedCount: number | null;
  detections: Detection[];
}

export interface Inspection {
  id: InspectionId;
  deviceId: string;
  deviceName: string;
  /** 장비별 표시 번호(예: #0142). 주소에는 쓰지 않는다. */
  sequenceNo: string;
  capturedAt: string;
  /** 기준 수량. 기준이 정해지기 전이면 null. 화면에는 inspectionRules.ts의 문구 함수로 적는다. */
  expectedCount: number | null;
  /** 검출 수량. 0은 0정, null은 판독 불가. */
  detectedCount: number | null;
  /** AI 비교 결과. learning·pattern_unconfirmed이면 null. */
  aiResult: AiResult | null;
  status: InspectionStatus;
  detections: Detection[];
  /** 대표 촬영본. 서버는 위쪽을 먼저 고른다. */
  image: { url: string | null; maskingStatus: MaskingStatus };
  /** 카메라별 촬영본. 가상 데이터에는 없다. */
  captures?: Capture[];
  /** 위·아래 카메라의 검출 수량이 서로 달라 판독 불가가 된 건 */
  countMismatch?: boolean;
  judgment: Judgment | null;
  /** 이전 판정 기록(오래된 것부터). 재판정하면 바뀌기 전 판정이 여기에 쌓이고 지우지 않는다(V1-410 수정 기록 보존). */
  judgmentHistory: Judgment[];
  /** 서버가 판정을 저장할 때마다 1 올린다. 저장 요청의 version이 다르면 409(동시 판정 충돌). */
  version: number;
}

export interface Device {
  id: string;
  name: string;
  /** 조제 모드. 서버는 주지 않는다(null). */
  mode: string | null;
  /** 기준 패턴(예: 3 → 2). 정해지지 않았으면 null */
  pattern: string | null;
  sessionNo: string | null;
  /** components에서 계산한 값. 직접 바꾸지 않는다. */
  connection: DeviceConnection;
  /** 장비 단위 마스킹 상태. 실패·알 수 없음이면 그 장비의 이미지는 모두 차단한다. */
  maskingStatus: MaskingStatus;
  offlineSince: string | null;
  components: DeviceComponents;
  session: DeviceSession;
}

/** 검수 건수. 서버 모드는 서버가 센 값을, 가상 데이터 모드는 화면이 가진 약포지로 센 값을 쓴다. */
export interface InspectionCounts {
  /** 오늘 촬영한 약포지 */
  today: number;
  /** 오늘 AI가 이상 가능성으로 분류한 약포지(판정한 뒤에도 남는다) */
  todaySuspected: number;
  /** 약사 판정이 필요한 약포지(날짜 제한 없음) */
  unconfirmed: number;
  /** 미확인 중 판독 불가 */
  unconfirmedUnreadable: number;
}

/** 판정 저장 요청 본문. AI 오검출이면 errorType·actionDone을 넣지 않는다. */
export interface JudgmentInput {
  decision: Decision;
  errorType?: ErrorType;
  memo: string;
  actionDone?: boolean;
  version: number;
  idempotencyKey: string;
}

export interface SaveResult { inspection: Inspection; unconfirmedCount: number }

/**
 * 409 응답 본문(계획 §5-3 "409(충돌, 현재 판정 포함)"). 서버 계약 확정 전 프런트 가정.
 * 팀 결정 14·회의 안건 1(임시값): 먼저 저장된 판정을 인정하고, 뒤에 저장하려는 약사에게 현재 판정을 보여 준 뒤 재판정 확인을 받는다.
 */
export interface JudgmentConflict { current: Inspection }

/** 이력 조회 기간. 기준일은 서버가 정한다(시연은 가상 데이터 기준일). */
export type HistoryPeriod = 'today' | 'yesterday' | '7d' | '30d';

/** 이력 조회 요청(계획 §5-3: 필터 값, page, pageSize). 정렬은 최신순 고정. */
export interface HistorySearch {
  period: HistoryPeriod;
  deviceId: string | null;
  aiResult: AiResult | null;
  decision: Decision | null;
  errorType: ErrorType | null;
  unconfirmedOnly: boolean;
  page: number;
  pageSize: number;
}

export interface HistoryPage {
  items: Inspection[];
  total: number;
  /** 실제로 돌려준 페이지. 요청 페이지가 마지막 페이지를 넘으면 마지막 페이지로 맞춘다. */
  page: number;
  pageSize: number;
  /** 기간의 시작·끝 날짜(YYYY-MM-DD, 한국 시간) */
  range: { from: string; to: string };
}
