import { checkAuthError } from '../../lib/api/client';
import * as mock from '../../mocks/mockSettings';
import type { PrivacyPolicy, Subscription } from './types';

// 설정 API 연동 지점(S-10·S-12, V1-802·804~806). 지금은 개발용 가상 서버(mocks/mockSettings.ts)를 부른다.
// 서버 연동 시 이 파일만 request()로 바꾼다. 화면은 이 함수들만 쓴다.
//
// 계약 가정(서버팀 확인 필요, 회의 안건 39·40):
// - 선택한 약국 기준이다. 약국 ID를 주소에 넣지 않는다(서버가 세션으로 정한다).
// - 개인정보 정책은 약국의 모든 역할이 읽을 수 있다. 구독은 관리약사만 읽을 수 있고, 아니면 403(D-013).
// - 둘 다 읽기 전용이다. 보관 기간 변경·요금제 변경·결제 요청은 없다.
// - 마스킹 상태(V1-803)는 여기서 받지 않고 실시간 이벤트(masking.status)를 쓴다(features/inspections/realtime.ts).
// - 알림 방식(V1-801)은 서버에 보내지 않고 이 브라우저에 저장한다(features/alerts/alertStore.ts, 회의 안건 12).

/** GET /settings/privacy */
export function fetchPrivacyPolicy(): Promise<PrivacyPolicy> {
  return mock.getPrivacyPolicy().catch(checkAuthError);
}

/** GET /subscription */
export function fetchSubscription(): Promise<Subscription> {
  return mock.getSubscription().catch(checkAuthError);
}
