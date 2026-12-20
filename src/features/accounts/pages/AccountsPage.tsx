import { Alert, Button, Modal, Result, Skeleton, Table } from 'antd';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { showNotice } from '../../../components/ui/noticeStore';
import { StatusTag } from '../../../components/ui/StatusTag';
import { usePageTitle } from '../../../hooks/usePageTitle';
import { ApiError, type ApiErrorKind } from '../../../lib/api/client';
import { roleLabel } from '../../auth/authRules';
import { refreshSession, useSession } from '../../auth/sessionStore';
import type { UserRole } from '../../auth/types';
import { conflictMessage, displayName, failureMessage, formatExpiry, inviteExpired, statusView } from '../accountRules';
import { cancelInvite, changeRole, conflictReason, deactivateAccount, fetchAccounts, reactivateAccount, resendInvite } from '../api';
import { InviteDialog } from '../components/InviteDialog';
import type { Account } from '../types';

type LoadState = { status: 'loading' } | { status: 'error'; kind: ApiErrorKind } | { status: 'ready'; rows: Account[] };

// S-09 계정 관리(V1-105~108). 선택한 약국의 계정 목록, 초대(대기 재전송·취소), 역할 지정, 비활성화(삭제 대신).
// 권한·규칙(관리약사만, 마지막 관리약사, 본인 비활성화)은 서버가 검사한다. 화면은 결과와 이유를 그 자리에서 알린다.
export function AccountsPage() {
  const session = useSession();
  // 약국을 바꾸면 처음부터 다시 불러온다.
  return session?.pharmacy ? <AccountsScreen key={session.pharmacy.id} pharmacyName={session.pharmacy.name} myId={session.user.id} /> : null;
}

function AccountsScreen({ pharmacyName, myId }: { pharmacyName: string; myId: string }) {
  usePageTitle('계정 관리');
  const navigate = useNavigate();
  const [modal, modalHolder] = Modal.useModal();
  const [load, setLoad] = useState<LoadState>({ status: 'loading' });
  const [inviteOpen, setInviteOpen] = useState(false);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const messageRef = useRef<HTMLDivElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  /**
   * 창(확인·초대)이 닫힌 뒤 포커스를 옮길 곳. antd는 창을 닫을 때 포커스를 연 버튼으로 돌려놓으므로,
   * 결과 안내로 옮기는 일은 창의 afterClose(포커스 복원 뒤)에서 한다. 취소하면 연 버튼에 그대로 남는다.
   */
  const dialogOpenRef = useRef(false);
  const focusAfterCloseRef = useRef<HTMLElement | null>(null);
  const afterDialogClose = () => {
    dialogOpenRef.current = false;
    focusAfterCloseRef.current?.focus();
    focusAfterCloseRef.current = null;
  };

  // 목록 요청 번호. 늦게 온 이전 응답이나 화면을 떠난 뒤의 응답은 버린다.
  const requestRef = useRef(0);
  const reload = useCallback(() => {
    const id = ++requestRef.current;
    setLoad({ status: 'loading' });
    fetchAccounts()
      .then(rows => { if (requestRef.current === id) setLoad({ status: 'ready', rows }); })
      .catch((cause: unknown) => { if (requestRef.current === id) setLoad({ status: 'error', kind: cause instanceof ApiError ? cause.kind : 'server' }); });
  }, []);

  useEffect(() => {
    reload();
    return () => { requestRef.current += 1; };
  }, [reload]);

  /** 결과 안내·오류로 포커스를 옮긴다. 누른 버튼이 사라지거나(비활성화 → 다시 활성화) 바뀔 수 있어서다. */
  function moveFocus(target: HTMLElement | null) {
    if (dialogOpenRef.current) focusAfterCloseRef.current = target;
    else requestAnimationFrame(() => target?.focus());
  }

  function announce(text: string) {
    setActionError(null);
    setMessage(text);
    moveFocus(messageRef.current);
  }

  /** 바꾸는 요청 공통: 성공하면 서버가 준 목록으로 바꾸고 안내, 실패하면 이유를 알린다. */
  async function run(id: string, request: () => Promise<Account[]>, success: string, verb: string): Promise<boolean> {
    if (pendingId) return false;
    setPendingId(id);
    setActionError(null);
    try {
      const rows = await request();
      setLoad({ status: 'ready', rows });
      announce(success);
      return true;
    } catch (cause) {
      const reason = conflictReason(cause);
      const kind = cause instanceof ApiError ? cause.kind : 'server';
      setMessage(null);
      setActionError(reason ? conflictMessage(reason) : failureMessage(kind, verb));
      moveFocus(errorRef.current);
      // 다른 관리약사가 먼저 바꿨을 수 있다. 목록을 새로 받는다.
      if (kind === 'not-found') reload();
      // 그 사이 내 역할이 약사로 바뀌었다: 권한 없음 안내로 바꾸고 세션(메뉴)도 새로 받는다.
      if (kind === 'forbidden') { setLoad({ status: 'error', kind }); void refreshSession().catch(() => undefined); }
      return false;
    } finally {
      setPendingId(null);
    }
  }

  function confirmRole(account: Account, role: UserRole) {
    const self = account.id === myId;
    const name = displayName(account);
    dialogOpenRef.current = true;
    modal.confirm({
      afterClose: afterDialogClose,
      title: self ? '내 역할을 약사로 바꿀까요?' : `역할을 ${roleLabel(role)}로 바꿀까요?`,
      content: self
        ? '바꾸면 계정 관리를 더 쓸 수 없고 실시간 검수로 이동합니다. 다시 관리약사가 되려면 다른 관리약사에게 요청해야 합니다.'
        : role === 'manager'
          ? `${name}(${account.email}) 계정은 이 약국의 계정을 초대·역할 변경·비활성화할 수 있게 됩니다.`
          : `${name}(${account.email}) 계정은 더 이상 계정을 관리할 수 없습니다.`,
      okText: `${roleLabel(role)}로 바꾸기`,
      cancelText: '취소',
      onOk: async () => {
        const done = await run(account.id, () => changeRole(account.id, role), `${name}의 역할을 ${roleLabel(role)}로 바꿨습니다.`, '역할을 바꾸지');
        if (done && self) {
          // 내 역할이 바뀌었으니 세션을 다시 받고(메뉴에서 계정 관리가 빠진다) 업무 화면으로 간다.
          await refreshSession().catch(() => undefined);
          showNotice('역할을 약사로 바꿨습니다. 계정 관리는 관리약사만 쓸 수 있습니다.', '/live');
          navigate('/live');
        }
      },
    });
  }

  function confirmDeactivate(account: Account) {
    const name = displayName(account);
    dialogOpenRef.current = true;
    modal.confirm({
      afterClose: afterDialogClose,
      title: '계정을 비활성화할까요?',
      content: `${name}(${account.email}) 계정은 ${pharmacyName}에 로그인할 수 없게 됩니다. 계정을 지우지 않으므로 판정 기록은 그대로 남고, 나중에 다시 활성화할 수 있습니다.`,
      okText: '비활성화',
      // 되돌리기 어려운 동작이라 창이 열리면 취소 버튼에 포커스를 둔다(Enter 한 번으로 실행되지 않게).
      autoFocusButton: 'cancel',
      okButtonProps: { danger: true },
      cancelText: '취소',
      onOk: () => run(account.id, () => deactivateAccount(account.id), `${name} 계정을 비활성화했습니다. 판정 기록은 그대로 남습니다.`, '비활성화하지'),
    });
  }

  function confirmCancelInvite(account: Account) {
    dialogOpenRef.current = true;
    modal.confirm({
      afterClose: afterDialogClose,
      title: '초대를 취소할까요?',
      content: `${account.email}에 보낸 초대 링크를 더 이상 쓸 수 없게 됩니다.`,
      okText: '초대 취소',
      // 되돌리기 어려운 동작이라 창이 열리면 취소 버튼에 포커스를 둔다(Enter 한 번으로 실행되지 않게).
      autoFocusButton: 'cancel',
      okButtonProps: { danger: true },
      cancelText: '닫기',
      onOk: () => run(account.id, () => cancelInvite(account.id), `${account.email} 초대를 취소했습니다.`, '초대를 취소하지'),
    });
  }

  function actionsFor(account: Account) {
    const name = displayName(account);
    const busy = pendingId !== null;
    const buttonProps = (id: string) => ({ size: 'small' as const, loading: pendingId === id, 'aria-disabled': busy });
    if (account.status === 'invited') {
      return (
        <div className="row-actions">
          <Button {...buttonProps(account.id)} aria-label={`${name} 초대 다시 보내기`}
            onClick={() => void run(account.id, () => resendInvite(account.id), `${account.email}에 초대 메일을 다시 보냈습니다. 이전 링크는 더 이상 쓸 수 없습니다.`, '초대를 다시 보내지')}>
            초대 다시 보내기
          </Button>
          <Button size="small" aria-disabled={busy} aria-label={`${name} 초대 취소`} onClick={() => !busy && confirmCancelInvite(account)}>초대 취소</Button>
        </div>
      );
    }
    if (account.status === 'inactive') {
      return (
        <div className="row-actions">
          <Button {...buttonProps(account.id)} aria-label={`${name} 다시 활성화`}
            onClick={() => void run(account.id, () => reactivateAccount(account.id), `${name} 계정을 다시 활성화했습니다.`, '다시 활성화하지')}>
            다시 활성화
          </Button>
        </div>
      );
    }
    const nextRole: UserRole = account.role === 'manager' ? 'pharmacist' : 'manager';
    return (
      <div className="row-actions">
        <Button size="small" aria-disabled={busy} aria-label={`${name} ${roleLabel(nextRole)}로 변경`} onClick={() => !busy && confirmRole(account, nextRole)}>
          {roleLabel(nextRole)}로 변경
        </Button>
        {account.id === myId
          ? <span className="muted small">본인 계정은 다른 관리약사가 비활성화할 수 있습니다.</span>
          : <Button size="small" danger aria-disabled={busy} aria-label={`${name} 비활성화`} onClick={() => !busy && confirmDeactivate(account)}>비활성화</Button>}
      </div>
    );
  }

  if (load.status === 'error' && load.kind === 'forbidden') {
    return (
      <Result
        status="403"
        title={<h1 className="result-title">관리약사만 계정을 관리할 수 있습니다</h1>}
        subTitle="계정 초대·역할 변경·비활성화는 이 약국의 관리약사가 합니다. 필요하면 관리약사에게 요청하세요."
        extra={<Link className="button-link primary" to="/live">실시간 검수로</Link>}
      />
    );
  }

  const rows = load.status === 'ready' ? load.rows : [];
  const count = (status: Account['status']) => rows.filter(row => row.status === status).length;

  return (
    <div className="screen-stack">
      {modalHolder}
      <div className="screen-heading">
        <div>
          <h1>계정 관리</h1>
          <p className="muted">{pharmacyName}의 계정입니다. 계정은 지우지 않고 비활성화해 판정 기록을 보존합니다.</p>
        </div>
        <Button type="primary" size="large" onClick={() => { dialogOpenRef.current = true; setInviteOpen(true); }} disabled={load.status !== 'ready'}>계정 초대</Button>
      </div>

      <section className="panel" aria-labelledby="accounts-title" aria-busy={load.status === 'loading'}>
        <div className="panel-heading">
          <h2 id="accounts-title">계정 목록</h2>
          {load.status === 'ready' && (
            <p className="muted num" data-testid="accounts-summary">전체 {rows.length}개 · 활성 {count('active')} · 대기 {count('invited')} · 비활성 {count('inactive')}</p>
          )}
        </div>
        {/* 결과 안내·오류. 영역은 항상 그려 두어 문구가 바뀔 때 화면 읽기 프로그램이 읽게 한다. */}
        <div className="accounts-feedback">
          <div ref={messageRef} tabIndex={-1} role="status" className="save-error-region" data-testid="accounts-message">
            {message && <p className="notice-inline ok">{message}</p>}
          </div>
          <div ref={errorRef} tabIndex={-1} role="alert" className="save-error-region">
            {actionError && <div className="save-error" data-testid="accounts-error"><strong>요청을 처리하지 못했습니다</strong><span>{actionError}</span></div>}
          </div>
        </div>
        {load.status === 'loading' && <Skeleton active paragraph={{ rows: 4 }} />}
        {load.status === 'error' && (
          <Alert
            type="error"
            showIcon
            message="계정 목록을 불러오지 못했습니다"
            description={failureMessage(load.kind, '불러오지')}
            action={<Button onClick={reload}>다시 시도</Button>}
          />
        )}
        {load.status === 'ready' && (
          <Table<Account>
            className="accounts-table"
            rowKey="id"
            dataSource={rows}
            pagination={false}
            locale={{ emptyText: '계정이 없습니다. 계정 초대로 약사를 추가하세요.' }}
            columns={[
              {
                title: '이름',
                key: 'name',
                render: (_, account) => account.name
                  ? <span>{account.name}{account.id === myId && <span className="self-mark"> (나)</span>}</span>
                  : <span className="muted">초대 수락 전</span>,
              },
              { title: '이메일', dataIndex: 'email', key: 'email', render: (email: string) => <span className="account-email" translate="no">{email}</span> },
              { title: '역할', dataIndex: 'role', key: 'role', render: (role: UserRole) => roleLabel(role) },
              {
                title: '상태',
                key: 'status',
                render: (_, account) => {
                  const view = statusView(account);
                  return (
                    <div className="status-cell">
                      <StatusTag tone={view.tone}>{view.label}</StatusTag>
                      {account.status === 'invited' && account.inviteExpiresAt && (
                        <span className="muted small">{inviteExpired(account) ? '링크가 만료됐습니다. 다시 보내세요.' : `${formatExpiry(account.inviteExpiresAt)}까지`}</span>
                      )}
                    </div>
                  );
                },
              },
              { title: '관리', key: 'actions', render: (_, account) => actionsFor(account) },
            ]}
          />
        )}
      </section>

      <InviteDialog
        open={inviteOpen}
        pharmacyName={pharmacyName}
        onClose={() => setInviteOpen(false)}
        afterClose={afterDialogClose}
        onInvited={(next, email) => {
          setInviteOpen(false);
          setLoad({ status: 'ready', rows: next });
          announce(`${email}에 초대 메일을 보냈습니다. 받은 사람이 비밀번호를 정하면 활성으로 바뀝니다.`);
        }}
      />
    </div>
  );
}
