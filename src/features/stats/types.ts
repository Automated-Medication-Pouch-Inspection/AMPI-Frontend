// 통계(S-11, V1-701·702) 서버 계약 가정. 회의 안건 41~44.

/** 집계 단위. 일은 그날 하루, 주는 월~일, 월은 달력 한 달(임시값, 회의 안건 41). */
export type StatsUnit = 'day' | 'week' | 'month';

export type ExportFormat = 'csv' | 'pdf';

/** 화면이 보내는 조회 조건. date가 null이면 서버가 오늘(서버 날짜)로 정한다. */
export interface StatsQuery {
  unit: StatsUnit;
  /** 기준 날짜(YYYY-MM-DD, 한국 날짜). 주·월은 이 날짜가 들어 있는 주·달을 본다. */
  date: string | null;
}

/** 막대 하나. 일 단위는 시간대(hour: "09"), 주·월 단위는 날짜(date: "2026-11-23"). */
export interface StatsBucket {
  key: string;
  count: number;
}

/** GET /stats?unit=&date= */
export interface StatsResult {
  unit: StatsUnit;
  /** 서버가 정한 기준 날짜. 요청에 날짜가 없거나 오늘보다 뒤면 오늘이 된다. */
  date: string;
  /** 집계한 기간(양 끝 포함). 오늘이 들어 있으면 to는 오늘이다. */
  range: { from: string; to: string };
  /** 서버 날짜 기준 오늘. 날짜 선택의 최댓값으로 쓴다. */
  today: string;
  /** 집계한 시각(ISO). 화면에 "HH:MM 기준"으로 보여 준다. */
  generatedAt: string;
  /** 검수 건수: 기간 안에 촬영한 약포지 */
  total: number;
  /** AI가 이상 가능성으로 본 건수 */
  suspected: number;
  /** AI가 판독하지 못한 건수 */
  unreadable: number;
  /** 이상 건(이상 가능성 + 판독 불가) 중 약사가 판정을 마친 건수(D-016 분모) */
  judged: number;
  /** 그중 약사가 AI 오검출로 판정한 건수(D-016 분자) */
  falsePositive: number;
  bucketKind: 'hour' | 'date';
  buckets: StatsBucket[];
}

/** POST /stats/export 응답. 서버가 만든 파일을 그대로 내려받는다(D-015: 조회한 기간 전체, 이미지 제외). */
export interface StatsFile {
  blob: Blob;
  fileName: string;
}
