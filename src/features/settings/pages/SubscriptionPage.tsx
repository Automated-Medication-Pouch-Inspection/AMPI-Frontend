import { Alert, Button, Result, Skeleton } from 'antd';
import { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { StatusTag } from '../../../components/ui/StatusTag';
import { useApiData } from '../../../hooks/useApiData';
import { usePageTitle } from '../../../hooks/usePageTitle';
import { formatDay } from '../../../utils/formatDate';
import { refreshSession, useSession } from '../../auth/sessionStore';
import { fetchSubscription } from '../api';
import { daysLeftText, licenseNotice, licenseTag, loadFailureMessage } from '../settingsRules';
import type { Subscription } from '../types';

// S-12 구독 및 라이선스(V1-804~806). 관리약사만 볼 수 있다(D-013). 읽기 전용이며 변경·결제는 없다.
export function SubscriptionPage() {
  usePageTitle('구독 및 라이선스');
  const { state, reload } = useApiData(fetchSubscription);
  const location = useLocation();
  const role = useSession()?.user.role;
  const forbidden = state.status === 'error' && state.kind === 'forbidden';

  // 쓰는 중에 역할이 약사로 바뀐 경우: 메뉴가 서버와 맞도록 세션을 새로 받는다.
  useEffect(() => {
    if (forbidden && role === 'manager') void refreshSession().catch(() => undefined);
  }, [forbidden, role]);

  if (forbidden) {
    return (
      <Result
        status="403"
        title={<h1 className="result-title">관리약사만 구독 정보를 볼 수 있습니다</h1>}
        subTitle="요금제와 라이선스 만료일은 이 약국의 관리약사에게 문의하세요."
        extra={<Link className="button-link primary" to="/settings/notifications" state={location.state}>알림 및 개인정보로</Link>}
      />
    );
  }

  return (
    <>
      <div className="screen-heading"><h1>구독 및 라이선스</h1></div>
      <section className="panel" aria-labelledby="subscription-title" aria-busy={state.status === 'loading'}>
        {state.status === 'ready' ? <SubscriptionDetail subscription={state.data} /> : (
          <>
            <h2 id="subscription-title" className="panel-title">구독 현황</h2>
            {state.status === 'loading'
              ? <div role="status"><span className="sr-only">구독 정보를 불러오는 중…</span><Skeleton active title={false} paragraph={{ rows: 3 }} /></div>
              : (
                <Alert
                  type="error"
                  showIcon
                  message="구독 정보를 불러오지 못했습니다"
                  description={loadFailureMessage(state.kind)}
                  action={<Button onClick={reload}>다시 시도</Button>}
                  data-testid="subscription-error"
                />
              )}
          </>
        )}
      </section>
    </>
  );
}

function SubscriptionDetail({ subscription }: { subscription: Subscription }) {
  const { planName, deviceCount, expiresOn, daysLeft } = subscription;
  const tag = licenseTag(subscription);
  const notice = licenseNotice(subscription);
  return (
    <>
      <div className="device-detail-heading">
        <h2 id="subscription-title">구독 현황</h2>
        <span data-testid="license-status"><StatusTag tone={tag.tone}>{tag.label}</StatusTag></span>
      </div>
      <dl className="info-list" data-testid="subscription-list">
        <dt>요금제</dt>
        <dd>{planName ?? <span className="muted">정보 없음</span>}</dd>
        <dt>등록 장비 수</dt>
        <dd className="num">{deviceCount}대</dd>
        <dt>라이선스 만료일</dt>
        <dd className="num">
          {expiresOn ? <>{formatDay(expiresOn)}{daysLeft !== null && <span className="muted"> · {daysLeftText(daysLeft)}</span>}</> : <span className="muted">정보 없음</span>}
        </dd>
      </dl>
      {notice && (
        <div className="notice-inline warning" data-testid="license-notice">
          <strong>{notice.title}</strong>
          <p>{notice.detail}</p>
        </div>
      )}
      {planName === null && (
        <p className="notice-inline" data-testid="plan-unknown">요금제 정보를 확인할 수 없습니다. 요금제가 정해지면 여기에 표시됩니다.</p>
      )}
    </>
  );
}
