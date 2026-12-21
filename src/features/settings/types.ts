// 설정(S-10 알림 및 개인정보, S-12 구독 및 라이선스) 서버 계약 가정. 회의 안건 39·40.

/** GET /settings/privacy */
export interface PrivacyPolicy {
  /** 검수 이미지 보관 기간(일, V1-802). 정책이 확정되기 전에는 null. */
  imageRetentionDays: number | null;
}

/** GET /subscription. 선택한 약국의 구독 현황(V1-804~806). */
export interface Subscription {
  /** 요금제 이름(V1-804). 요금제가 정해지지 않았으면 null. */
  planName: string | null;
  /** 구독에 등록된 장비 수(V1-805) */
  deviceCount: number;
  /** 라이선스 만료일(YYYY-MM-DD, 한국 날짜, V1-806). 이 날까지 쓸 수 있다고 본다. 정해지지 않았으면 null. */
  expiresOn: string | null;
  /** 서버 날짜 기준 만료일까지 남은 일수. 당일 0, 지났으면 음수. PC 시계가 틀려도 맞게 보이도록 서버가 계산한다. */
  daysLeft: number | null;
}
