import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, type ApiErrorKind } from '../../lib/api/client';
import { fetchHistory } from '../inspections/api';
import type { HistoryPage } from '../inspections/types';
import { parseHistoryQuery, queryKey, toHistorySearch, type HistoryQuery } from './historyQuery';

// 이력 조회 상태(계획 §3-2 로딩·빈 결과·조회 실패, §4-3 S-05 버튼 표).
// - 조회·페이지 이동·조건 초기화: 먼저 요청하고, 성공하면 URL을 바꾼다. 실패하면 URL·결과·입력을 그대로 둔다.
// - 새로고침·뒤로 가기·상세에서 복귀: URL 조건으로 다시 요청한다.
// - 요청 중에는 새 조회 요청을 무시한다(뒤로 가기처럼 URL이 바뀐 경우만 새 요청이 앞선 요청을 대신한다).

interface Request { query: HistoryQuery; navigate: boolean }

export interface HistoryResultState {
  data: HistoryPage | null;
  /** data가 답한 조건의 키(queryKey). URL 키와 다르면 지금 URL의 결과가 아니다. */
  dataKey: string | null;
  /** 성공한 조회를 URL에 반영하는 중이면 그 키. URL 갱신은 한 박자 늦게 그려지므로 그 사이에도 결과를 유지한다. */
  committingKey: string | null;
  loading: boolean;
  error: { kind: ApiErrorKind; request: Request } | null;
}

/** search: 화면을 그린 주소의 조건 문자열. urlKey는 여기서 모르는 값을 뺀 것이다. */
export function useHistoryResults(urlKey: string, search: string, commit: (query: HistoryQuery, replace: boolean) => void) {
  const [state, setState] = useState<HistoryResultState>({ data: null, dataKey: null, committingKey: null, loading: true, error: null });
  const latestId = useRef(0);
  /** URL을 바꾸지 않는 마지막 요청과 그 조건. 그 사이 URL이 다른 조건으로 바뀌면 쓸모가 없어진다. */
  const urlRequest = useRef({ id: 0, key: '' });
  const busy = useRef(false);
  const dataKey = useRef<string | null>(null);
  /** 조회를 반영한 URL이 그려질 때 함께 바뀐다. 그려지기 전에 뒤로 가면 urlKey가 바뀌지 않아 이것으로 알아챈다. */
  const [drawn, setDrawn] = useState(0);
  const commitRef = useRef(commit);
  useEffect(() => { commitRef.current = commit; }, [commit]);
  const drawnSearch = useRef(search);
  useEffect(() => { drawnSearch.current = search; }, [search]);

  const load = useCallback(async (request: Request) => {
    const id = ++latestId.current;
    if (!request.navigate) urlRequest.current = { id, key: queryKey(request.query) };
    busy.current = true;
    setState(current => ({ ...current, loading: true, error: null }));
    try {
      const data = await fetchHistory(toHistorySearch(request.query));
      if (id !== latestId.current) return;
      busy.current = false;
      // 마지막 쪽보다 큰 쪽을 요청하면 서버가 마지막 쪽을 돌려준다. URL도 그 쪽으로 맞춘다(기록을 남기지 않고 바꾼다).
      const query = data.page === request.query.page ? request.query : { ...request.query, page: data.page };
      const adjusted = query !== request.query;
      dataKey.current = queryKey(query);
      const navigate = request.navigate || adjusted;
      setState({ data, dataKey: dataKey.current, committingKey: navigate ? dataKey.current : null, loading: false, error: null });
      if (!navigate) return;
      commitRef.current(query, !request.navigate);
      setDrawn(count => count + 1);
    } catch (cause) {
      if (id !== latestId.current) return;
      busy.current = false;
      setState(current => ({ ...current, loading: false, error: { kind: cause instanceof ApiError ? cause.kind : 'server', request } }));
    }
  }, []);

  // URL이 바뀌었는데 그 조건의 결과가 없으면 불러온다(첫 진입·새로고침·뒤로 가기·상세에서 복귀).
  useEffect(() => {
    if (dataKey.current === urlKey) {
      // 다른 조건을 부르러 갔다가 결과 전에 돌아왔으면 그 요청은 버린다. 늦게 온 답이나 실패가 지금 결과를 지우지 않게 한다.
      const abandoned = urlRequest.current.id === latestId.current && urlRequest.current.key !== urlKey;
      if (abandoned) {
        latestId.current += 1;
        busy.current = false;
      }
      setState(current => ({ ...current, committingKey: null, ...(abandoned && { loading: false, error: null }) }));
      return;
    }
    // 앞선 이동이 늦게 그려진 것이고(주소는 이미 다르다), 지금 주소의 결과는 이미 있다. 이전 조건을 다시 부르지 않는다. 곧 지금 주소로 그려진다.
    const address = new URLSearchParams(window.location.search);
    if (address.toString() !== drawnSearch.current && dataKey.current === queryKey(parseHistoryQuery(address))) return;
    setState(current => ({ ...current, committingKey: null }));
    void load({ query: parseHistoryQuery(new URLSearchParams(urlKey)), navigate: false });
  }, [urlKey, drawn, load]);

  // 화면을 떠나면 늦게 온 응답을 버린다.
  useEffect(() => () => { latestId.current += 1; }, []);

  // 지금 보여 주는 결과의 조건. 조회에 성공하면 결과가 URL보다 먼저 그려지므로, 그 사이에는 반영하는 중인 조건이다.
  const shownKey = state.committingKey ?? urlKey;

  /** 조회·페이지 이동·조건 초기화. 요청 중이면 무시한다. */
  const run = useCallback((query: HistoryQuery) => {
    if (busy.current) return;
    // 지금과 같은 조건이면 URL은 그대로 두고 결과만 새로 받는다.
    void load({ query, navigate: queryKey(query) !== shownKey });
  }, [load, shownKey]);

  const retry = useCallback(() => {
    if (busy.current || !state.error) return;
    void load(state.error.request);
  }, [load, state.error]);

  // 그 조건에 대한 결과만 보여 준다(뒤로 가기 직후 등에는 이전 조건의 결과를 섞지 않는다).
  const current = state.data && state.dataKey === shownKey ? state.data : null;

  return { result: current, shownKey, loading: state.loading, error: state.error, run, retry };
}

export function historyErrorMessage(kind: ApiErrorKind) {
  // 이 두 가지는 서버 모드에서만 온다.
  if (kind === 'pharmacy-changed') return '다른 탭에서 약국을 바꿨습니다. 이 화면도 곧 바뀐 약국으로 바뀝니다.';
  if (kind === 'validation') return '서버가 조회 조건을 받아들이지 않았습니다. 조건을 초기화한 뒤 다시 조회하세요.';
  if (kind === 'network') return '네트워크 연결을 확인한 뒤 다시 시도하세요.';
  if (kind === 'unauthorized') return '로그인이 만료돼 조회하지 못했습니다. 다시 로그인한 뒤 조회하세요.';
  if (kind === 'forbidden') return '이 약국의 검수 이력을 볼 권한이 없습니다. 관리약사에게 권한을 확인하세요.';
  return '잠시 후 다시 시도하세요. 계속되면 관리자에게 알려 주세요.';
}
