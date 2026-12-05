import { ApiError, checkAuthError } from '../../lib/api/client';
import { queryHistory, saveJudgment as saveMockJudgment } from '../../mocks/mockStore';
import type { HistoryPage, HistorySearch, Inspection, InspectionId, JudgmentInput, SaveResult } from './types';

// 실제 API 연동 지점. 지금은 개발용 메모리 저장소를 호출합니다.
// 서버 연동 시 request('/inspections/:id/judgment', { method: 'POST' })로 바꾸고 ApiError를 그대로 던집니다.

/**
 * 판정 저장과 재판정(V1-405·410)은 같은 요청을 쓴다. 서버는 version으로 둘을 구분한다.
 * - 화면이 본 version = 서버 version: 저장(이미 판정이 있으면 재판정, 기존 판정은 기록으로 남김)
 * - 다르면 409 + 현재 판정(JudgmentConflict). 화면은 재판정 확인을 거쳐 새 version으로 다시 보낸다.
 * - 권한은 서버가 검사한다(403). 화면 숨김으로 대신하지 않는다.
 * - 판정자(judgedBy)는 서버가 로그인 세션으로 정한다. 요청 본문에 넣지 않는다(4-2단계).
 * - 401이면 인증 기능에 알려 다시 로그인하게 한다(checkAuthError).
 */
export function saveJudgment(id: InspectionId, input: JudgmentInput): Promise<SaveResult> {
  return saveMockJudgment(id, input).catch(checkAuthError);
}

/** 409 응답에서 현재 판정을 꺼낸다. 형식이 다르면 null(화면은 일반 충돌 문구를 보여 준다). 실제 연동 시 런타임 검증으로 바꾼다. */
export function conflictCurrent(error: unknown): Inspection | null {
  if (!(error instanceof ApiError) || error.kind !== 'conflict') return null;
  const detail = error.detail as { current?: Partial<Inspection> } | undefined;
  const current = detail?.current;
  return current && typeof current.id === 'string' && typeof current.version === 'number' ? current as Inspection : null;
}

/** 검수 이력 조회. 서버 연동 시 request('/inspections?period=&device=…')로 바꾼다. */
export function fetchHistory(search: HistorySearch): Promise<HistoryPage> {
  return queryHistory(search).catch(checkAuthError);
}
