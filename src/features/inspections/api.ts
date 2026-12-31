import { ApiError, checkAuthError } from '../../lib/api/client';
import { serverMode } from '../../lib/api/mode';
import { queryHistory, saveJudgment as saveMockJudgment } from '../../mocks/mockStore';
import { pharmacyRequest } from '../auth/pharmacyRequest';
import { refreshFeed } from './feedPolling';
import { toInspection } from './feedResponse';
import { applySavedInspection } from './feedStore';
import type { HistoryPage, HistorySearch, Inspection, InspectionId, JudgmentInput, SaveResult } from './types';
import { toHistoryPage, toInspectionAnswer, toSaveResult, type InspectionAnswer } from './workflowResponse';

// 약포지 상세·판정·이력 API(S-04·S-05). 서버 모드는 실제 서버를, 기본값은 개발용 메모리 저장소를 부른다.

const inspectionPath = (id: InspectionId) => `inspections/${encodeURIComponent(id)}`;

/** GET /inspections/:id. 서버 모드에서만 쓴다. 가상 데이터는 화면이 저장소를 직접 읽는다(judgment/useInspectionDetail.ts). */
export async function fetchInspection(id: InspectionId): Promise<InspectionAnswer> {
  return toInspectionAnswer(await pharmacyRequest(inspectionPath(id)));
}

/**
 * 판정 저장과 재판정(V1-405·410)은 같은 요청을 쓴다. 서버는 version으로 둘을 구분한다.
 * - 화면이 본 version = 서버 version: 저장(이미 판정이 있으면 재판정, 기존 판정은 기록으로 남김)
 * - 다르면 409 + 현재 판정(JudgmentConflict). 화면은 재판정 확인을 거쳐 새 version으로 다시 보낸다.
 * - 권한은 서버가 검사한다(403). 화면 숨김으로 대신하지 않는다.
 * - 판정자(judgedBy)는 서버가 로그인 세션으로 정한다. 요청 본문에 넣지 않는다(4-2단계).
 * - 401이면 인증 기능에 알려 다시 로그인하게 한다(checkAuthError).
 */
export async function saveJudgment(id: InspectionId, input: JudgmentInput): Promise<SaveResult> {
  if (!serverMode) return saveMockJudgment(id, input).catch(checkAuthError);
  try {
    const result = toSaveResult(await pharmacyRequest(`${inspectionPath(id)}/judgment`, { method: 'POST', body: JSON.stringify(input) }), id);
    applySavedInspection(result.inspection, result.unconfirmedCount);
    return result;
  } finally {
    // 실패해도 묻는다. 다른 약사가 먼저 저장했거나, 답만 받지 못하고 저장됐을 수 있다.
    refreshFeed();
  }
}

/** 409 응답에서 현재 판정을 꺼낸다. 형식이 다르면 null(화면은 일반 충돌 문구를 보여 준다). */
export function conflictCurrent(error: unknown): Inspection | null {
  if (!(error instanceof ApiError) || error.kind !== 'conflict') return null;
  const current = (error.detail as { current?: Partial<Inspection> } | undefined)?.current;
  if (serverMode) {
    try { return toInspection(current); } catch { return null; }
  }
  return current && typeof current.id === 'string' && typeof current.version === 'number' ? current as Inspection : null;
}

/** 검수 이력 조회. 값이 없는 조건은 보내지 않는다. 기간의 기준일(한국 날짜)은 서버가 정한다. */
export async function fetchHistory(search: HistorySearch): Promise<HistoryPage> {
  if (!serverMode) return queryHistory(search).catch(checkAuthError);
  const params = new URLSearchParams({ period: search.period, page: String(search.page), pageSize: String(search.pageSize) });
  if (search.deviceId) params.set('deviceId', search.deviceId);
  if (search.aiResult) params.set('aiResult', search.aiResult);
  if (search.decision) params.set('decision', search.decision);
  if (search.errorType) params.set('errorType', search.errorType);
  if (search.unconfirmedOnly) params.set('unconfirmedOnly', 'true');
  return toHistoryPage(await pharmacyRequest(`inspections?${params}`));
}
