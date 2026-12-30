import { Alert, Button, Grid, Skeleton } from 'antd';
import { useCallback, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { usePageTitle } from '../../../hooks/usePageTitle';
import { serverMode } from '../../../lib/api/mode';
import { useSession } from '../../auth/sessionStore';
import { useLiveData } from '../../inspections/useInspectionStore';
import { HistoryCards } from '../components/HistoryCards';
import { HistoryTable } from '../components/HistoryTable';
import { HistoryFilterForm } from '../components/HistoryFilterForm';
import { HistoryPagination } from '../components/HistoryPagination';
import { defaultFilters, describeFilters, isDefaultFilters, parseHistoryQuery, queryKey, toSearchParams, type HistoryFilters, type HistoryQuery } from '../historyQuery';
import { historyErrorMessage, useHistoryResults } from '../useHistoryResults';

// S-05 검수 이력. 조건은 URL에 있어 새로고침·뒤로 가기·상세에서 복귀할 때 같은 조건과 결과로 돌아온다.
// CSV·PDF 내보내기는 통계(S-11)에 있다(D-015).
export function HistoryPage() {
  // 다른 탭에서 약국을 바꾸면 이 화면을 연 채로 약국이 바뀐다. 이전 약국의 결과를 남기지 않고 다시 조회한다.
  return <HistoryScreen key={useSession()?.pharmacy?.id} />;
}

function HistoryScreen() {
  usePageTitle('검수 이력');
  const mobile = Grid.useBreakpoint().xl === false;
  // 장비 목록은 실시간 검수 데이터에 있다. 받기 전에는 주소의 장비 조건을 모르는 값으로 보고 지우지 않는다.
  const live = useLiveData();
  const devices = live.counts && live.devices;
  const [params, setParams] = useSearchParams();
  const deviceIds = devices?.map(device => device.id);
  const applied = parseHistoryQuery(params, deviceIds);
  const urlKey = queryKey(applied);
  const commit = useCallback((query: HistoryQuery, replace: boolean) => setParams(toSearchParams(query), { replace }), [setParams]);
  // 알 수 없는 값을 기본값으로 되돌렸으면 주소창도 정리된 조건으로 바꾼다(기록을 남기지 않는다).
  useEffect(() => {
    if (params.toString() !== urlKey) setParams(new URLSearchParams(urlKey), { replace: true });
  }, [params, urlKey, setParams]);
  const { result, shownKey, loading, error, run, retry } = useHistoryResults(urlKey, params.toString(), commit);
  // 상세에서 돌아올 주소, 쪽 이동, 적용 조건은 URL이 아니라 표에 보이는 결과의 조건을 쓴다.
  const shown = parseHistoryQuery(new URLSearchParams(shownKey), deviceIds);
  const currentUrl = `/history${shownKey ? `?${shownKey}` : ''}`;
  const submit = (filters: HistoryFilters) => run({ ...filters, page: 1 });
  const headingRef = useRef<HTMLHeadingElement>(null);
  // 빈 결과의 초기화 버튼은 조회 후 사라지므로 포커스를 결과 제목으로 옮긴다.
  const resetButton = !isDefaultFilters(applied) && (
    <Button onClick={() => { submit(defaultFilters); headingRef.current?.focus(); }}>조건 초기화</Button>
  );

  return (
    <div className="screen-stack">
      <div className="screen-heading">
        <div>
          <h1>검수 이력</h1>
          <p className="muted">약포지 촬영 기록과 약사 판정을 조회합니다.</p>
        </div>
      </div>

      <HistoryFilterForm applied={applied} devices={devices} busy={loading} onSubmit={submit} />

      <p className="sr-only" role="status">
        {loading ? '검수 이력을 불러오는 중…' : result ? `조회 결과 ${result.total}건` : ''}
      </p>

      <section className="panel" aria-labelledby="history-result-title" aria-busy={loading}>
        <div className="panel-heading">
          <div>
            <h2 id="history-result-title" ref={headingRef} tabIndex={-1}>
              {result ? <>조회 결과 <span className="num">{result.total.toLocaleString('ko-KR')}</span>건 · 최신순</> : '조회 결과'}
            </h2>
            <p className="muted small result-summary">
              적용 조건: {describeFilters(shown, devices)}
              {result && <> · <span className="num">{result.range.from === result.range.to ? result.range.from : `${result.range.from} ~ ${result.range.to}`}</span></>}
            </p>
          </div>
          {!serverMode && <span className="muted">시연 데이터</span>}
        </div>

        {error && (
          <Alert
            className="history-error"
            type="error"
            showIcon
            role="alert"
            message="검수 이력을 불러오지 못했습니다"
            description={`${historyErrorMessage(error.kind)}${result ? ' 아래는 이전에 불러온 결과입니다.' : ''}`}
            // 다시 시도가 끝나면 이 알림이 사라지므로 포커스를 결과 제목으로 옮긴다.
            action={<Button onClick={() => { retry(); headingRef.current?.focus(); }} aria-disabled={loading || undefined}>다시 시도</Button>}
          />
        )}

        {!result && loading && (
          <div className="history-loading">
            <p className="muted">검수 이력을 불러오는 중…</p>
            <Skeleton active paragraph={{ rows: 6 }} title={false} />
          </div>
        )}

        {result && result.total === 0 && (
          <div className="history-empty">
            <p className="empty-title">조건에 맞는 검수 이력이 없습니다.</p>
            <p className="muted">기간을 넓히거나 다른 조건으로 조회하세요.</p>
            {resetButton}
          </div>
        )}

        {result && result.total > 0 && (
          <>
            {mobile ? (
              <HistoryCards items={result.items} currentUrl={currentUrl} />
            ) : (
              <HistoryTable items={result.items} currentUrl={currentUrl} loading={loading} />
            )}
            <HistoryPagination
              page={result.page}
              total={result.total}
              pageSize={result.pageSize}
              busy={loading}
              onChange={page => run({ ...shown, page })}
            />
          </>
        )}
      </section>
    </div>
  );
}
