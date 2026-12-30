import { Alert, Button, Grid, Modal, Result, Skeleton } from 'antd';
import { startTransition, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useBlocker, useNavigate, useParams } from 'react-router-dom';
import { holdExit, requestExit } from '../../../components/ui/exitHold';
import { setLeaveGuard } from '../../../components/ui/leaveGuard';
import { showNotice } from '../../../components/ui/noticeStore';
import { usePageTitle } from '../../../hooks/usePageTitle';
import { ApiError } from '../../../lib/api/client';
import { serverMode } from '../../../lib/api/mode';
import { formatRecent, formatTime } from '../../../utils/formatDate';
import { PharmacyLeftError } from '../../auth/pharmacyRequest';
import { useSession } from '../../auth/sessionStore';
import { conflictCurrent, saveJudgment } from '../../inspections/api';
import { recordedDecisionLabels, errorTypeLabels } from '../../inspections/constants';
import { isMaskingBlocked } from '../../inspections/masking';
import type { Inspection, Judgment } from '../../inspections/types';
import { ImageViewer } from '../components/ImageViewer';
import { JudgmentForm, type JudgmentFormHandle } from '../components/JudgmentForm';
import { JudgmentHistory } from '../components/JudgmentHistory';
import { JudgmentInfo } from '../components/JudgmentInfo';
import { NeighborCaptures } from '../components/NeighborCaptures';
import { canJudge, canRejudge, emptyValues, isDirty, isSaveUncertain, loadErrorMessage, sameJudgment, requestFor, saveProblem, toInput, validate, valuesFromJudgment, type FieldError, type FormValues, type SaveProblem, type SentRequest } from '../judgmentRules';
import { useInspectionDetail } from '../useInspectionDetail';
import { useReturnTarget } from '../useReturnTarget';

// S-04 이상 약포지 판정과 재판정(V1-405~410). 직전·직후로 이동하면 id를 key로 줘서 폼을 새 검수 건 기준으로 초기화한다.
//
// 동시 판정(팀 결정 14·회의 안건 1 임시값): 먼저 저장된 판정을 인정한다. 뒤에 저장하려는 약사는 409를 받고,
// 현재 판정(판정자·시각·결과)을 본 뒤 "내 판정으로 변경"(재판정) 또는 "저장된 판정 유지"를 고른다.

/** 입력 중인 판정. baseVersion은 입력을 시작할 때 본 서버 version이다(저장 요청에 그대로 보낸다). */
interface EditSession { kind: 'new' | 'revise'; baseVersion: number; initial?: FormValues }

/** "박민준님이 14:33:02에 실제 오류(정제 부족)로 판정했습니다" 형식. 이름의 받침과 상관없이 맞도록 "님이"를 붙인다. */
function describeJudgment(judgment: Judgment) {
  const detail = judgment.errorType ? `${recordedDecisionLabels[judgment.decision]}(${errorTypeLabels[judgment.errorType]})` : recordedDecisionLabels[judgment.decision];
  return `${judgment.judgedBy}님이 ${formatRecent(judgment.judgedAt)}에 ${detail}로 판정했습니다`;
}

export function JudgmentPage() {
  const { id = '' } = useParams();
  // 다른 탭에서 약국을 바꾸면 이 화면을 연 채로 약국이 바뀐다. 이전 약국의 약포지와 입력을 남기지 않는다.
  const pharmacyId = useSession()?.pharmacy?.id;
  return <JudgmentScreen key={`${pharmacyId} ${id}`} id={id} />;
}

function JudgmentScreen({ id }: { id: string }) {
  const mobile = Grid.useBreakpoint().xl === false;
  const detail = useInspectionDetail(id);
  const storeItem = detail.status === 'ready' ? detail.item : undefined;
  // 저장이나 409 응답으로 받은 현재 판정. 실시간 이벤트가 아직 오지 않았어도 화면은 서버의 최신 판정을 보여 준다.
  const [conflictItem, setConflictItem] = useState<Inspection | null>(null);
  const item = conflictItem && (!storeItem || conflictItem.version > storeItem.version) ? conflictItem : storeItem;
  usePageTitle(detail.status === 'missing' ? '검수 건을 찾을 수 없음' : '약포지 판정');
  const { target, entryState } = useReturnTarget();
  const navigate = useNavigate();
  const [modal, modalHolder] = Modal.useModal();
  // 재판정 확인 조건: 판정자가 로그인한 약사 본인인지(V1-410). 이름으로 비교하는 것은 판정 기록이 이름만 갖고 있어서다(서버 연동 시 사용자 ID로 바꾼다).
  const me = useSession()?.user.name;

  const [edit, setEdit] = useState<EditSession | null>(null);
  const [values, setValues] = useState<FormValues>(emptyValues);
  const [fieldErrors, setFieldErrors] = useState<FieldError[]>([]);
  const [saveError, setSaveError] = useState<SaveProblem | null>(null);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [conflictOpen, setConflictOpen] = useState(false);
  const [seenVersion, setSeenVersion] = useState(item?.version);
  // 저장됐는지 확인하지 못한 요청(서버 모드). 실시간 검수에 같은 판정이 나타나면 저장된 것으로 본다.
  const [unsure, setUnsure] = useState<{ version: number; values: FormValues } | null>(null);
  const savingRef = useRef(false);
  // 마지막 저장 요청. 같은 내용을 다시 보내면 같은 중복 방지 번호를 쓴다.
  const sentRef = useRef<SentRequest | null>(null);
  const formRef = useRef<JudgmentFormHandle>(null);
  const rejudgeButtonRef = useRef<HTMLButtonElement>(null);
  const statusRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);

  // 아직 입력하지 않은 새 판정 폼은 서버 상태를 따라간다(다른 약사가 판정하면 보기로 바뀐다).
  // 입력을 시작하면(edit) 그 시점의 version에 고정하고, 이후 다른 약사의 저장은 안내만 한다.
  const active: EditSession | null = edit ?? (item && canJudge(item) ? { kind: 'new', baseVersion: item.version } : null);
  const revising = active?.kind === 'revise';
  const dirty = active !== null && isDirty(values, active.initial);
  // 충돌 확인 창이 떠 있는 동안에는 같은 내용을 창에서 보여 주므로 안내를 겹쳐 띄우지 않는다.
  const changedElsewhere = Boolean(edit && item?.judgment && item.version !== edit.baseVersion && !saving && !conflictOpen);

  // 보기 화면에서 다른 약사의 판정이 실시간으로 들어오면 알린다(렌더 중 파생 상태 갱신).
  if (item && item.version !== seenVersion) {
    setSeenVersion(item.version);
    // 같은 계정의 다른 탭에서 저장한 경우도 알린다(이 화면이 저장했다면 이미 이동했다).
    // 처음 불러온 판정(seenVersion이 아직 없음)은 새로 들어온 것이 아니다.
    if (seenVersion !== undefined && !edit && !saving && item.judgment) setStatus(`${describeJudgment(item.judgment)}.`);
  }

  // 답을 받지 못한 저장이 서버에는 됐으면, 같은 판정을 또 묻지 않고 저장된 판정을 보여 준다.
  useLayoutEffect(() => {
    if (!unsure || saving || !item?.judgment || item.version !== unsure.version + 1) return;
    setUnsure(null);
    const saved = item.judgment.judgedBy === me && sameJudgment(valuesFromJudgment(item.judgment), unsure.values);
    if (!saved || !sameJudgment(values, unsure.values)) return;
    setEdit(null);
    setValues(emptyValues);
    setSaveError(null);
    setStatus('보낸 판정이 서버에 저장된 것을 확인했습니다.');
    requestAnimationFrame(() => statusRef.current?.focus());
  }, [unsure, saving, item, me, values]);

  // 저장하는 중에 이 화면을 떠났는지. 떠난 뒤에 온 답이 사용자를 다른 화면으로 옮기지 않게 한다.
  const openRef = useRef(true);
  useEffect(() => {
    openRef.current = true;
    return () => { openRef.current = false; };
  }, []);

  // 불러온 뒤에 없는 약포지임을 알게 되면 화면이 통째로 바뀐다. 잃어버린 포커스를 제목으로 옮긴다.
  const missingRef = useRef<HTMLHeadingElement>(null);
  const wasLoading = useRef(false);
  useEffect(() => {
    if (detail.status === 'missing' && wasLoading.current && document.activeElement === document.body) missingRef.current?.focus();
    wasLoading.current = detail.status === 'loading';
  }, [detail.status]);

  // 저장을 마치고 나가는 중인지. 주소가 먼저 바뀌고 화면은 조금 뒤에 바뀐다(느린 컴퓨터일수록 늦다).
  // 그 사이에 누른 뒤로 가기 등을 저장하지 않은 입력이 있다고 막지 않는다. 이 화면에 남아 다시 입력하면 원래대로 막는다.
  const savedRef = useRef(false);
  useEffect(() => { if (!edit) savedRef.current = false; }, [edit]);

  // 저장하지 않은 입력이 있으면 새로고침·탭 닫기 전에 경고한다.
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { if (!savedRef.current) event.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  // 저장하는 중에 띄운 이동 확인 창을 닫는 함수. 저장이 끝나면 창의 문구가 더는 맞지 않는다.
  const closeSavingConfirm = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (saving) return;
    closeSavingConfirm.current?.();
    closeSavingConfirm.current = null;
  }, [saving]);

  function confirmLeave(proceed: () => void, stay?: () => void) {
    const answer = (then?: () => void) => () => { closeSavingConfirm.current = null; then?.(); };
    const confirm = modal.confirm({
      title: savingRef.current ? '판정을 저장하는 중입니다' : revising ? '저장하지 않은 판정 변경이 있습니다' : '저장하지 않은 판정이 있습니다',
      content: savingRef.current && serverMode
        ? '이미 보낸 판정은 이동한 뒤에도 저장될 수 있습니다. 결과가 나오면 이동한 화면에서 알려 드립니다. 그 전에 창을 닫거나 로그아웃되면 알릴 수 없으니, 약포지를 다시 열어 확인하세요.'
        : unsure
        ? '앞서 보낸 판정이 서버에 저장됐는지 확인하지 못했습니다. 이동한 뒤 약포지를 다시 열어 확인하세요.'
        : revising
        ? '이동하면 변경한 내용이 사라지고 저장된 판정은 그대로 남습니다.'
        : '이동하면 입력한 내용이 사라지고 이 약포지는 미확인으로 남습니다.',
      okText: savingRef.current && serverMode ? '이동' : '저장하지 않고 이동',
      cancelText: '계속 입력',
      // 무심코 누른 Enter로 입력이 사라지지 않게 안전한 버튼에 처음 포커스를 둔다.
      autoFocusButton: 'cancel',
      onOk: answer(proceed),
      onCancel: answer(stay),
    });
    if (!savingRef.current) return;
    closeSavingConfirm.current = () => {
      // 저장 실패 안내로 옮긴 포커스를 처음 누른 링크로 되돌리지 않는다.
      confirm.update({ focusTriggerAfterClose: false });
      confirm.destroy();
      stay?.();
    };
  }

  // 이미 확인했거나 저장을 마친 이동은 다시 묻지 않는다.
  const leavingRef = useRef(false);
  function leave(go: () => void) {
    leavingRef.current = true;
    try { go(); } finally { leavingRef.current = false; }
  }

  // 이상 알림처럼 화면 밖에서 이동을 요청할 때도 같은 확인을 거친다.
  const confirmLeaveRef = useRef(confirmLeave);
  confirmLeaveRef.current = confirmLeave;
  useEffect(() => {
    if (!dirty && !saving) return;
    return setLeaveGuard(proceed => {
      if (savedRef.current) proceed();
      else confirmLeaveRef.current(() => leave(proceed));
    });
  }, [dirty, saving]);

  // 상단 탭·장비 요약·복귀 링크·직전·직후 링크·브라우저 뒤로 가기 등 앱 안 이동은 모두 여기서 막고 확인한다.
  // 새 탭 열기(Cmd/Ctrl·가운데 클릭)는 이 화면을 떠나지 않으므로 막히지 않는다.
  const blocker = useBlocker(({ currentLocation, nextLocation }) =>
    (dirty || savingRef.current) && !leavingRef.current && !savedRef.current && currentLocation.pathname !== nextLocation.pathname);
  const blockerRef = useRef(blocker);
  blockerRef.current = blocker;
  const leaveOpenRef = useRef(false);
  useEffect(() => {
    // 확인 창이 떠 있는 동안 뒤로 가기를 또 눌러도 창은 하나만 띄운다.
    if (blocker.state !== 'blocked' || leaveOpenRef.current) return;
    // 앞으로 가기로 약국 선택 화면에 가는 것도 약국 변경이다. 그 화면에서는 저장 결과를 알릴 수 없다.
    if (savingRef.current && blocker.location.pathname === '/select-pharmacy') {
      requestExit(() => undefined);
      blocker.reset();
      return;
    }
    leaveOpenRef.current = true;
    const close = (action: 'proceed' | 'reset') => { leaveOpenRef.current = false; blockerRef.current[action]?.(); };
    confirmLeaveRef.current(() => close('proceed'), () => close('reset'));
  }, [blocker]);

  if (detail.status === 'missing') {
    return (
      <Result
        status="404"
        title={<h1 className="result-title" ref={missingRef} tabIndex={-1}>검수 건을 찾을 수 없습니다</h1>}
        subTitle={`요청한 검수 건(${id})이 없거나 삭제됐습니다. 목록에서 다시 선택하세요.`}
        extra={<Link className="button-link primary" to={target.to}>{target.label}</Link>}
      />
    );
  }

  // 제목은 불러오기 전후로 같은 자리에 둔다. 화면이 열릴 때 제목으로 옮긴 포커스를 잃지 않게 한다.
  const heading = (
    <div className="screen-heading">
      <div>
        <Link to={target.to} className="back-link">← {target.label}</Link>
        <h1 ref={titleRef} tabIndex={-1}>{item ? `${item.deviceName} · ${item.sequenceNo} 약포지 판정` : '약포지 판정'}</h1>
        <p className="muted">AI 결과를 확인하고 약사 판정을 기록하세요.</p>
      </div>
    </div>
  );
  if (detail.status !== 'ready' || !item) {
    return (
      <div className="screen-stack">
        {modalHolder}
        {heading}
        {detail.status === 'error' ? (
          <Alert
            type="error"
            showIcon
            role="alert"
            data-testid="judgment-load-error"
            message="약포지를 불러오지 못했습니다"
            description={loadErrorMessage(detail.kind)}
            // 다시 시도하면 이 안내가 사라지므로 포커스를 제목으로 옮긴다.
            action={<Button onClick={() => { detail.retry(); titleRef.current?.focus(); }}>다시 시도</Button>}
          />
        ) : (
          <section className="panel" role="status" data-testid="judgment-loading">
            <p className="muted">약포지를 불러오는 중…</p>
            <Skeleton active paragraph={{ rows: 6 }} title={false} />
          </section>
        )}
      </div>
    );
  }

  const { device, pastRecord } = detail;
  const blocked = isMaskingBlocked(item, device, pastRecord);

  function updateValues(patch: Partial<FormValues>) {
    if (!edit && active) setEdit(active);
    setStatus(null);
    setValues(current => ({ ...current, ...patch }));
    setFieldErrors(current => current.filter(error => !(error.field in patch) && !(patch.decision && error.field === 'errorType' && patch.decision !== 'error')));
    setSaveError(null);
  }

  /** 재판정 시작. base는 확인 창에 보여 준 판정이다. 그 사이 바뀌었으면 저장할 때 409로 다시 확인한다. */
  function startRevise(base: Inspection) {
    const initial = valuesFromJudgment(base.judgment!);
    setEdit({ kind: 'revise', baseVersion: base.version, initial });
    setValues(initial);
    setFieldErrors([]);
    setSaveError(null);
    setStatus(null);
    requestAnimationFrame(() => formRef.current?.focusField('decision'));
  }

  /** V1-410: 다른 약사의 판정은 판정자를 보여 준 뒤 재확인한다. 내 판정은 바로 수정한다(임시값). */
  function requestRevise() {
    if (!item?.judgment) return;
    const base = item;
    const judgment = item.judgment;
    if (judgment.judgedBy === me) { startRevise(base); return; }
    modal.confirm({
      title: '다른 약사의 판정을 변경할까요?',
      content: `${describeJudgment(judgment)}. 변경하면 기존 판정은 판정 기록에 남습니다.`,
      okText: '판정 변경',
      cancelText: '취소',
      // 다른 약사의 판정을 바꾸는 쪽은 Enter 한 번으로 실행되지 않게 안전한 버튼에 처음 포커스를 둔다(WCAG 3.3.4).
      autoFocusButton: 'cancel',
      onOk: () => startRevise(base),
    });
  }

  function exitEdit() {
    setEdit(null);
    setValues(emptyValues);
    setFieldErrors([]);
    setSaveError(null);
  }

  function cancelRevise() {
    const exit = () => { exitEdit(); requestAnimationFrame(() => rejudgeButtonRef.current?.focus()); };
    if (!dirty) { exit(); return; }
    modal.confirm({ title: '변경한 내용을 버릴까요?', content: '저장된 판정은 그대로 남습니다.', okText: '변경 버리기', cancelText: '계속 수정', autoFocusButton: 'cancel', onOk: exit });
  }

  /** 409: 먼저 저장된 판정을 보여 주고 고르게 한다. */
  function showConflict(current: Inspection) {
    const judgment = current.judgment!;
    setUnsure(null);
    setConflictItem(current);
    setSeenVersion(current.version);
    const keepSaved = (message: string) => {
      exitEdit();
      setStatus(message);
      requestAnimationFrame(() => statusRef.current?.focus());
    };
    // 내 입력이 먼저 저장된 판정과 같으면 바꿀 것이 없다.
    if (sameJudgment(values, valuesFromJudgment(judgment))) {
      keepSaved(`${describeJudgment(judgment)}. 입력한 판정과 같아 따로 저장하지 않았습니다.`);
      return;
    }
    // 답을 받지 못한 저장이 서버에는 됐거나, 같은 계정의 다른 탭에서 저장했다.
    const mine = serverMode && judgment.judgedBy === me;
    setConflictOpen(true);
    modal.confirm({
      title: mine ? '이미 저장한 내 판정이 있습니다' : '다른 약사가 먼저 판정했습니다',
      content: (
        <>
          <p>{describeJudgment(judgment)}.</p>
          <p>{mine ? '지금 입력한 판정으로 바꿀까요? 바꾸면 이미 저장한 판정은 판정 기록에 남습니다.' : `내 판정으로 바꿀까요? 바꾸면 ${judgment.judgedBy}의 판정은 판정 기록에 남습니다.`}</p>
        </>
      ),
      okText: mine ? '입력한 판정으로 변경' : '내 판정으로 변경',
      cancelText: '저장된 판정 유지',
      // 다른 약사의 판정을 바꾸는 쪽은 Enter 한 번으로 실행되지 않게 안전한 버튼에 처음 포커스를 둔다(WCAG 3.3.4).
      autoFocusButton: 'cancel',
      afterClose: () => setConflictOpen(false),
      onOk: () => {
        setEdit({ kind: 'revise', baseVersion: current.version, initial: valuesFromJudgment(judgment) });
        void handleSave(current.version);
      },
      onCancel: () => keepSaved(`${judgment.judgedBy}의 판정을 유지했습니다. 입력한 내용은 저장하지 않았습니다.`),
    });
  }

  /** 저장하는 중에 이 화면을 떠났으면 지금 보는 화면에서 결과만 알린다. 옮기지 않는다. */
  function reportAfterLeaving(message: string) {
    if (!serverMode || openRef.current) return false;
    showNotice(message, window.location.pathname);
    return true;
  }

  /** override: 충돌 확인 뒤 다시 보낼 때의 서버 version. 이때는 재판정으로 저장한다. */
  async function handleSave(override?: number) {
    if (!item || !active || savingRef.current) return; // 저장 중 재요청 무시(완료 조건 5)
    const errors = override === undefined ? validate(values, active.initial) : [];
    setFieldErrors(errors);
    if (errors.length) {
      formRef.current?.focusField(errors[0].field);
      return;
    }
    const revised = override !== undefined || active.kind === 'revise';
    savingRef.current = true;
    const releaseExit = holdExit();
    setSaving(true);
    setSaveError(null);
    setStatus(null);
    const label = `${item.deviceName} ${item.sequenceNo}`;
    const body = toInput(values, override ?? active.baseVersion);
    try {
      const sent = requestFor(sentRef.current, item.id, body, () => crypto.randomUUID());
      sentRef.current = sent;
      const result = await saveJudgment(item.id, { ...body, idempotencyKey: sent.idempotencyKey });
      const saved = result.inspection.judgment!;
      savingRef.current = false;
      if (reportAfterLeaving(`${label} 판정이 저장됐습니다`)) return;
      const parts = [
        revised ? `${label} 판정을 변경했습니다` : `${label} 판정이 저장됐습니다`,
        recordedDecisionLabels[saved.decision],
        saved.errorType ? errorTypeLabels[saved.errorType] : null,
        saved.judgedBy,
        formatTime(saved.judgedAt),
        revised ? null : `미확인 ${result.unconfirmedCount}건 남음`,
      ];
      // 답을 받지 못해 다시 보낸 사이 다른 약사가 판정을 바꿨으면, 서버는 내 판정이 아니라 지금 판정을 돌려준다.
      const replaced = result.inspection.version > body.version + 1;
      showNotice(replaced ? `${label} 판정은 저장됐고, 그 뒤 ${describeJudgment(saved)}` : parts.filter(Boolean).join(' · '), target.pathname);
      savedRef.current = true;
      leave(() => navigate(target.to)); // D-003 들어온 화면으로 자동 복귀
      // 화면이 바뀌기 전에 뒤로 가면 이 화면이 그대로 남는다. 그때 입력하던 폼이 아니라 저장된 판정을 보여 준다.
      startTransition(() => {
        setConflictItem(result.inspection);
        setSaving(false);
        exitEdit();
      });
    } catch (cause) {
      savingRef.current = false;
      if (cause instanceof PharmacyLeftError) return;
      const error = cause instanceof ApiError ? cause : new ApiError('server', null);
      if (reportAfterLeaving(`${label} ${isSaveUncertain(error) ? '판정이 저장됐는지 확인하지 못했습니다' : '판정을 저장하지 못했습니다'}. 약포지를 다시 열어 확인하세요.`)) return;
      setSaving(false);
      if (isSaveUncertain(error)) setUnsure({ version: body.version, values });
      // 이미 처리된 번호다. 다음에는 새 번호로 보낸다.
      if (error.code === 'judgment_idempotency_key_reused') sentRef.current = null;
      const current = conflictCurrent(cause);
      if (current?.judgment) { showConflict(current); return; }
      if (current) {
        // 판정 없이 version만 바뀐 충돌: 최신 version으로 맞춰 다시 저장할 수 있게 한다(같은 409 반복 방지).
        setConflictItem(current);
        setSeenVersion(current.version);
        setEdit(session => session && { ...session, baseVersion: current.version });
      }
      setSaveError(saveProblem(error, revised, unsure !== null));
      requestAnimationFrame(() => formRef.current?.focusSaveError());
    } finally {
      releaseExit();
    }
  }

  const statusText = changedElsewhere && item?.judgment
    ? `${describeJudgment(item.judgment)}. 입력한 내용은 그대로 있습니다. 저장하면 판정을 바꿀지 다시 확인합니다.`
    : status;

  return (
    <div className="screen-stack">
      {modalHolder}
      {heading}

      <div className="judgment-grid">
        <div className="screen-stack">
          <section className="panel" aria-labelledby="image-title">
            <div className="panel-heading">
              <h2 id="image-title">약포지 이미지</h2>
              <span className="muted">{item.sequenceNo} · {formatRecent(item.capturedAt)}</span>
            </div>
            <ImageViewer item={item} device={device} pastRecord={pastRecord} />
          </section>
          <details className="neighbor-details" open={!mobile}>
            <summary>직전·직후 약포지 비교</summary>
            <NeighborCaptures
              previous={detail.previous}
              next={detail.next}
              device={device}
              pastRecord={pastRecord}
              entryState={entryState}
            />
          </details>
        </div>

        <section className="panel" aria-labelledby="judgment-title">
          <h2 id="judgment-title">약사 판정</h2>
          <JudgmentInfo item={item} />
          <div ref={statusRef} tabIndex={-1} role="status" className="judgment-status-region" data-testid="judgment-status">
            {statusText && <p className={changedElsewhere ? 'notice-inline warning' : 'notice-inline'}>{statusText}</p>}
          </div>
          {active ? (
            <>
              {revising && <p className="notice-inline">판정을 변경합니다. 저장하면 기존 판정은 판정 기록에 남습니다.</p>}
              {blocked && <p className="notice-inline">이미지가 차단된 건입니다. 실물 약포지를 직접 확인한 뒤 판정하세요.</p>}
              <JudgmentForm ref={formRef} values={values} onChange={updateValues} fieldErrors={fieldErrors} saving={saving} saveError={saveError} onSave={() => void handleSave()} revising={revising} onCancel={cancelRevise} />
            </>
          ) : canRejudge(item) ? (
            <div className="rejudge-row">
              <Button ref={rejudgeButtonRef} size="large" onClick={requestRevise}>판정 변경</Button>
              <p className="muted small">
                {item.judgment!.judgedBy === me
                  ? '판정을 바꾸면 기존 판정은 판정 기록에 남습니다.'
                  : `${item.judgment!.judgedBy}의 판정입니다. 변경하기 전에 다시 확인합니다. 기존 판정은 판정 기록에 남습니다.`}
              </p>
            </div>
          ) : (
            <p className="notice-inline" role="note">
              {item.status === 'learning'
                ? '이 약의 기준 수량을 배우는 중입니다. 기준이 정해지면 다시 비교합니다. 이상이면 알리고, 그때 판정할 수 있습니다.'
                : 'AI가 개수 일치로 본 약포지입니다. 약사 판정 대상이 아닙니다.'}
            </p>
          )}
          <JudgmentHistory item={item} />
          {!serverMode && <p className="muted small">시연 데이터로만 저장되며 새로고침하면 초기화됩니다.</p>}
        </section>
      </div>
    </div>
  );
}
