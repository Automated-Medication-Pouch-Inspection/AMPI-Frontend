import { checkAuthError } from '../../lib/api/client';
import * as mock from '../../mocks/mockAdmin';
import type { AdminOverview } from './types';

// 운영자 콘솔 API 연동 지점(S-13, V1-901~905). 지금은 개발용 가상 서버(mocks/mockAdmin.ts)를 부른다.
// 서버 연동 시 이 파일만 request()로 바꾼다. 화면은 이 함수만 쓴다.
//
// 계약 가정(서버팀 확인 필요, 회의 안건 45~54):
// - 운영자만 쓸 수 있다. 권한은 서버가 검사하고 아니면 403. 화면 숨김으로 대신하지 않는다.
// - 전체 약국의 장비를 한 번에 돌려준다. 약국이 많아지면 필터·페이지를 서버로 옮긴다.
// - 장비 상태와 버전만 있다. 판정 기록·이미지·메모는 응답에 넣지 않는다(안건 47).
// - 원격 조작(V1-902)·배포(V1-903)·판정 데이터 열람과 추출(V1-904·905) 요청은 정해지지 않아 만들지 않았다.

/** GET /admin/devices */
export function fetchAdminOverview(): Promise<AdminOverview> {
  return mock.getOverview().catch(checkAuthError);
}
