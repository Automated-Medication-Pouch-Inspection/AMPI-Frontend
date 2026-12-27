import type { ComponentStatus, DeviceComponent, Inspection, MaskingStatus, SessionStatus } from './types';

// 실시간 이벤트 계약(계획 §5-3). 서버 계약이 정해지기 전의 프런트 가정이다.
// 모든 이벤트는 순서 번호(seq)와 발생 시각(occurredAt)을 가진다. 재연결 후에는 마지막으로 받은 seq 다음부터 다시 받는다.

interface EventBase {
  /** 연결 전체에서 1씩 증가하는 순서 번호. 누락 복구에 쓴다. */
  seq: number;
  /** 장비·서버에서 일이 일어난 시각(ISO). 받은 시각이 아니다. */
  occurredAt: string;
}

/** 새 약포지 촬영·AI 결과. 이미지 URL은 마스킹이 정상일 때만 온다(계획 §3-3-5). */
export interface InspectionCreatedEvent extends EventBase {
  type: 'inspection.created';
  inspection: Inspection;
}

/**
 * 이미 보낸 약포지의 검수 결과가 바뀜. 기준이 정해져 앞의 약포지를 다시 판정했거나, 기준 없이 검수가 끝났을 때 온다.
 * 약사 판정이 아니므로 version은 그대로일 수 있다. 받는 쪽은 version이 같아도 반영한다.
 */
export interface InspectionUpdatedEvent extends EventBase {
  type: 'inspection.updated';
  inspection: Inspection;
}

/**
 * 다른 약사(또는 다른 탭)가 판정을 저장·변경함(계획 §5-3 inspection.judged). 저장 후의 검수 건 전체를 보낸다.
 * 받는 쪽은 version이 더 큰 경우에만 반영한다.
 */
export interface InspectionJudgedEvent extends EventBase {
  type: 'inspection.judged';
  inspection: Inspection;
}

/** 장비 구성 요소 상태. 바뀐 구성 요소만 보낸다. */
export interface DeviceStatusEvent extends EventBase {
  type: 'device.status';
  deviceId: string;
  components: Partial<Record<DeviceComponent, ComponentStatus>>;
}

export interface SessionStatusEvent extends EventBase {
  type: 'session.status';
  deviceId: string;
  status: SessionStatus;
  sessionNo: string;
}

/** 장비 단위 마스킹 상태. */
export interface MaskingStatusEvent extends EventBase {
  type: 'masking.status';
  deviceId: string;
  status: MaskingStatus;
}

export type RealtimeEvent = InspectionCreatedEvent | InspectionUpdatedEvent | InspectionJudgedEvent | DeviceStatusEvent | SessionStatusEvent | MaskingStatusEvent;

/** 이벤트 본문(seq·occurredAt은 보내는 쪽이 붙인다). */
export type RealtimeEventBody =
  | Omit<InspectionCreatedEvent, keyof EventBase>
  | Omit<InspectionUpdatedEvent, keyof EventBase>
  | Omit<InspectionJudgedEvent, keyof EventBase>
  | Omit<DeviceStatusEvent, keyof EventBase>
  | Omit<SessionStatusEvent, keyof EventBase>
  | Omit<MaskingStatusEvent, keyof EventBase>;

/** 브라우저 ↔ 서버 실시간 연결 상태. 장비 연결과 별개다. */
export type RealtimeLinkStatus = 'connected' | 'reconnecting';

export interface RealtimeHandlers {
  onEvent: (event: RealtimeEvent) => void;
  onLinkStatus: (status: RealtimeLinkStatus) => void;
}
