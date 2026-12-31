import type { ApiError, ApiErrorKind } from '../../lib/api/client';
import { serverMode } from '../../lib/api/mode';
import { isUnconfirmed, needsReview } from '../inspections/inspectionRules';
import type { Decision, ErrorType, Inspection, Judgment, JudgmentInput } from '../inspections/types';

// S-04 판정 폼의 활성·검증 규칙(순수 함수). 계획 §4-3, D-002.

export interface FormValues {
  decision?: Decision;
  errorType?: ErrorType;
  memo: string;
  actionDone: boolean;
}

export type FieldName = 'decision' | 'errorType';
export interface FieldError { field: FieldName; message: string }

export const emptyValues: FormValues = { memo: '', actionDone: false };

/** 오류 유형·조치 완료는 실제 오류를 골랐을 때만 활성. */
export function isErrorDetailEnabled(values: FormValues) {
  return values.decision === 'error';
}

/** 판정 대상: 미확인인 건. 개수 일치 건(D-005 미구현)과 기준을 배우는 중인 건은 판정하지 않는다. */
export function canJudge(item: Inspection) {
  return isUnconfirmed(item);
}

/**
 * 재판정 대상(V1-410): 판정이 있는 건. 오늘·지난 기록 모두(기간 제한은 팀 확인 필요).
 * 누가 바꿀 수 있는지는 서버가 정한다(403). 화면은 버튼을 숨기지 않는다.
 */
export function canRejudge(item: Inspection) {
  return needsReview(item) && Boolean(item.judgment);
}

/** 재판정 폼의 시작값: 저장된 판정. 화면에서 고를 수 없는 확인 불가면 비워 둔다. */
export function valuesFromJudgment(judgment: Judgment): FormValues {
  const decision = judgment.decision === 'unverifiable' ? undefined : judgment.decision;
  return { decision, errorType: judgment.errorType, memo: judgment.memo, actionDone: judgment.actionDone ?? false };
}

/** 전송될 내용 기준으로 같은지 본다(AI 오검출이면 오류 유형·조치 완료는 비교하지 않는다). */
export function sameJudgment(a: FormValues, b: FormValues) {
  if (a.decision !== b.decision || a.memo.trim() !== b.memo.trim()) return false;
  return a.decision !== 'error' || (a.errorType === b.errorType && a.actionDone === b.actionDone);
}

/** 오류 유형 필수는 계획 §5-2 #8 제안을 따른다(팀 확정 전). 재판정이면 바뀐 내용이 있어야 한다. */
export function validate(values: FormValues, initial?: FormValues): FieldError[] {
  if (!values.decision) return [{ field: 'decision', message: '실제 오류 또는 AI 오검출을 선택하세요.' }];
  if (values.decision === 'error' && !values.errorType) return [{ field: 'errorType', message: '실제 오류의 오류 유형을 선택하세요.' }];
  if (initial && sameJudgment(values, initial)) return [{ field: 'decision', message: '저장된 판정과 같습니다. 판정·오류 유형·메모·조치 완료 중 하나를 바꾸거나 변경 취소를 누르세요.' }];
  return [];
}

/** 전송 본문. AI 오검출이면 오류 유형·조치 완료를 넣지 않는다(완료 조건 6). 폼 값은 그대로 남겨 다시 실제 오류를 고르면 복원한다. */
export type JudgmentBody = Omit<JudgmentInput, 'idempotencyKey'>;
export function toInput(values: FormValues, version: number): JudgmentBody {
  const base = { decision: values.decision!, memo: values.memo.trim(), version };
  return values.decision === 'error' ? { ...base, errorType: values.errorType, actionDone: values.actionDone } : base;
}

/** 마지막으로 보낸 저장 요청의 내용과 중복 방지 번호. */
export interface SentRequest { fingerprint: string; idempotencyKey: string }

/**
 * 중복 방지 번호(idempotencyKey)를 정한다. 같은 검수 건에 같은 내용(판정·오류 유형·메모·조치 완료·version)을
 * 다시 보내면 직전 번호를 그대로 쓴다. 응답만 못 받은 요청을 다시 보내도 서버가 한 번만 처리한다.
 * 하나라도 다르면 새 번호를 만든다. 같은 번호를 쓰면 서버가 고친 내용을 무시하고 예전 결과를 돌려주기 때문이다.
 */
export function requestFor(previous: SentRequest | null, id: string, body: JudgmentBody, newKey: () => string): SentRequest {
  const fingerprint = JSON.stringify([id, body.decision, body.errorType ?? null, body.actionDone ?? null, body.memo, body.version]);
  return previous?.fingerprint === fingerprint ? previous : { fingerprint, idempotencyKey: newKey() };
}

/** 새 판정은 입력이 하나라도 있으면, 재판정은 저장된 판정과 다르면 변경 있음. */
export function isDirty(values: FormValues, initial?: FormValues) {
  if (initial) return !sameJudgment(values, initial);
  return Boolean(values.decision || values.errorType || values.memo.trim() || values.actionDone);
}

/** 저장 실패 안내. title: 무슨 일인지, message: 이유와 할 일, note: 입력한 내용과 약포지의 상태 */
export interface SaveProblem { title: string; message: string; note: string }

/**
 * 서버에 저장됐는지 알 수 없는 실패(서버 모드). 요청은 닿았는데 답만 받지 못했을 수 있어 "저장하지 못했습니다"라고 적지 않는다.
 * 같은 내용을 다시 보내면 중복 방지 번호가 같아 한 번만 기록된다(requestFor).
 */
export function isSaveUncertain(error: ApiError) {
  return serverMode && (error.kind === 'network' || error.kind === 'invalid-response' || [502, 503, 504].includes(error.status ?? 0));
}

/** maybeSaved: 앞서 보낸 저장의 답을 받지 못해, 이번에 실패했어도 그때 저장됐을 수 있는지 */
export function saveProblem(error: ApiError, revising: boolean, maybeSaved: boolean): SaveProblem {
  if (isSaveUncertain(error)) {
    return {
      title: '판정이 저장됐는지 확인하지 못했습니다',
      message: error.kind === 'network' ? '서버의 답을 받지 못했습니다. 네트워크 연결을 확인한 뒤 다시 저장하세요.' : '서버의 답을 읽을 수 없습니다. 잠시 후 다시 저장하세요.',
      note: '입력한 내용은 그대로 있습니다. 같은 내용으로 다시 저장하면 한 번만 기록됩니다.',
    };
  }
  return { title: '판정을 저장하지 못했습니다', message: saveErrorMessage(error), note: saveErrorNote(error, revising, maybeSaved) };
}

function saveErrorNote(error: ApiError, revising: boolean, maybeSaved: boolean) {
  if (error.kind === 'pharmacy-changed') return '이 약포지를 판정하려면 원래 약국을 다시 고르세요.';
  if (error.code === 'pouch_not_reviewable') return '입력한 내용은 저장하지 않았습니다. 목록에서 다시 확인하세요.';
  if (maybeSaved) return '입력한 내용은 그대로 있습니다. 앞서 보낸 판정은 서버에 저장됐을 수 있습니다. 다시 저장하면 확인할 수 있습니다.';
  return revising
    ? '입력한 내용은 그대로 있습니다. 저장된 판정은 바뀌지 않았습니다. 판정 변경 저장을 다시 누르세요.'
    : '입력한 내용은 그대로 있습니다. 이 약포지는 미확인 상태로 남아 있습니다. 판정 저장을 다시 누르세요.';
}

function saveErrorMessage({ kind, code }: ApiError) {
  switch (kind) {
    case 'network': return '네트워크 연결이 끊겨 저장하지 못했습니다. 연결을 확인한 뒤 다시 저장하세요.';
    case 'unauthorized': return '로그인이 만료돼 저장하지 못했습니다. 다시 로그인한 뒤 저장하세요.';
    case 'forbidden': return '이 판정을 저장·변경할 권한이 없습니다. 관리약사에게 권한을 확인하세요.';
    case 'pharmacy-changed': return '다른 탭에서 약국을 바꿔 저장하지 못했습니다. 이 화면도 곧 바뀐 약국으로 바뀝니다.';
    case 'untrusted-origin': return '허용되지 않은 웹 주소에서 접속해 저장할 수 없습니다. 서비스 담당자에게 지금 접속한 주소를 알려 주세요.';
    case 'conflict': return '다른 약사가 먼저 판정을 저장했습니다. 저장된 판정을 확인한 뒤 다시 저장하세요.';
    case 'not-found': return '검수 건을 찾을 수 없어 저장하지 못했습니다. 목록에서 다시 선택하세요.';
    case 'validation': return code === 'pouch_not_reviewable' ? '검수 결과가 바뀌어 지금은 판정할 수 없는 약포지입니다.' : '입력값을 확인한 뒤 다시 저장하세요.';
    default: return '서버 오류로 저장하지 못했습니다. 잠시 후 다시 저장하세요.';
  }
}

/** 약포지를 불러오지 못한 이유(서버 모드). 없는 약포지는 따로 안내한다. */
export function loadErrorMessage(kind: ApiErrorKind) {
  switch (kind) {
    case 'network': return '서버의 답을 받지 못했습니다. 네트워크 연결을 확인한 뒤 다시 시도하세요.';
    case 'unauthorized': return '로그인이 만료됐습니다. 다시 로그인하면 이 화면으로 돌아옵니다.';
    case 'forbidden': return '이 약국의 약포지를 볼 권한이 없습니다. 관리약사에게 권한을 확인하세요.';
    case 'pharmacy-changed': return '다른 탭에서 약국을 바꿨습니다. 이 화면도 곧 바뀐 약국으로 바뀝니다.';
    case 'invalid-response': return '서버가 보낸 약포지 정보를 읽을 수 없습니다. 계속되면 관리자에게 알려 주세요.';
    default: return '서버 오류로 불러오지 못했습니다. 잠시 후 다시 시도하세요.';
  }
}
