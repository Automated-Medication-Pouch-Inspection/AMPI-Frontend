import { checkAuthError } from '../../lib/api/client';
import * as mock from '../../mocks/mockStats';
import type { ExportFormat, StatsFile, StatsQuery, StatsResult } from './types';

// 통계 API 연동 지점(S-11, V1-701·702). 지금은 개발용 가상 서버(mocks/mockStats.ts)를 부른다.
// 서버 연동 시 이 파일만 request()로 바꾼다. 화면은 이 함수들만 쓴다.
//
// 계약 가정(서버팀 확인 필요, 회의 안건 41~44):
// - 선택한 약국 기준이다. 약국 ID를 주소에 넣지 않는다(서버가 세션으로 정한다).
// - 약국의 모든 역할이 볼 수 있다(임시값). 권한은 서버가 검사하고 아니면 403.
// - 기간(일·주·월의 시작과 끝)은 서버가 정해 range로 돌려준다. PC 시계가 틀려도 같은 기간을 보도록 오늘도 서버가 정한다.
// - 내보내기 파일은 서버가 만든다(D-015: 조회한 기간 전체, 이미지 제외). 건수가 많을 때의 비동기 생성은 서버팀과 정한다.

/** GET /stats?unit=&date= */
export function fetchStats(query: StatsQuery): Promise<StatsResult> {
  return mock.getStats(query).catch(checkAuthError);
}

/** POST /stats/export { unit, date, format } → 파일 */
export function exportStats(query: StatsQuery, format: ExportFormat): Promise<StatsFile> {
  return mock.exportStats(query, format).catch(checkAuthError);
}
