// S-06 장비 상태(V1-201~207)에 필요한 장비 정보. 연결·구성 요소·세션·마스킹 상태는 실시간 이벤트로 받는
// 공유 도메인 Device(features/inspections/types.ts)에 있고, 여기에는 자주 바뀌지 않는 정보만 둔다.

/** GET /devices 한 줄(서버 계약 가정, 회의 안건 32). */
export interface DeviceInfo {
  id: string;
  /** 소프트웨어(Edge PC 검수 프로그램) 버전(V1-206) */
  softwareVersion: string;
  /** AI 판독 모델 버전(V1-206) */
  modelVersion: string;
  /** 서버가 알고 있는 마지막 촬영 시각(V1-205). 없으면 null. 화면을 연 뒤 들어온 촬영이 더 최근이면 그 값을 쓴다. */
  lastCapturedAt: string | null;
  /** 약국에 등록된 날(YYYY-MM-DD, 한국 날짜) */
  registeredAt: string;
}
