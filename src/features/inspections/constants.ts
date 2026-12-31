import type { AiResult, CameraView, ComponentStatus, Decision, DeviceComponent, ErrorType, HistoryPeriod, InspectionStatus, RecordedDecision, SessionStatus } from './types';

// 화면 문구 기준(D-006). AI 결과를 최종 판정처럼 표현하지 않는다.
export const aiResultLabels: Record<AiResult, string> = {
  match: '개수 일치',
  suspected: '이상 가능성',
  unreadable: '판독 불가',
};

/** AI가 비교하지 못한 약포지의 표시(임시값, 안건 S03-3). */
export const noResultLabels: Record<Extract<InspectionStatus, 'learning' | 'pattern_unconfirmed'>, string> = {
  learning: '기준을 배우는 중',
  pattern_unconfirmed: '기준 미확정',
};

export const decisionLabels: Record<Decision, string> = {
  error: '실제 오류',
  'false-positive': 'AI 오검출',
};

/** 저장된 판정의 표시. 판정을 고르는 곳에는 decisionLabels를 쓴다. */
export const recordedDecisionLabels: Record<RecordedDecision, string> = { ...decisionLabels, unverifiable: '확인 불가' };

export const cameraViewLabels: Record<CameraView, string> = { top: '상단 카메라', bottom: '하단 카메라' };

export const unconfirmedLabel = '미확인';

export const errorTypeLabels: Record<ErrorType, string> = {
  missing: '정제 부족',
  extra: '정제 과다',
  'wrong-drug': '다른 약품',
  foreign: '이물질',
  packaging: '포장 불량',
  other: '기타',
};

export const errorTypes = Object.keys(errorTypeLabels) as ErrorType[];

export const historyPeriodLabels: Record<HistoryPeriod, string> = {
  today: '오늘',
  yesterday: '어제',
  '7d': '최근 7일',
  '30d': '최근 30일',
};

export const componentLabels: Record<DeviceComponent, string> = {
  camera: '카메라',
  edge: 'Edge PC',
  server: '서버 통신',
};

export const componentStatusLabels: Record<ComponentStatus, string> = {
  ok: '정상',
  warning: '주의',
  disconnected: '끊김',
  waiting: '연결 대기',
};

export const sessionStatusLabels: Record<SessionStatus, string> = {
  inspecting: '검수 중',
  'waiting-capture': '촬영 대기',
  'pattern-missing': '판정 보류',
  unreadable: '판독 불가',
  paused: '일시정지',
  idle: '촬영 대기',
};

/** 세션 상태 설명(Figma E-01 문구 기준). 0이나 빈 값을 정상처럼 보이지 않게 한다. */
export const sessionStatusMessages: Record<SessionStatus, string> = {
  inspecting: '카메라 켜짐 · 연속 판독',
  'waiting-capture': '첫 약포지를 기다리고 있습니다',
  'pattern-missing': '기준 패턴 확인이 필요합니다 · 개수 이상 판정을 하지 않습니다',
  unreadable: 'AI가 최근 약포지를 판독하지 못하고 있습니다 · 약사 확인이 필요합니다',
  paused: '현재 검수를 일시정지했습니다 · 이 구간은 판정하지 않습니다',
  idle: '진행 중인 검수가 없습니다',
};
