import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, type ApiErrorKind } from '../lib/api/client';

export type ApiData<T> = { status: 'loading' } | { status: 'error'; kind: ApiErrorKind } | { status: 'ready'; data: T };

/**
 * 화면이 열릴 때 한 번 불러오는 조회 요청(장비 정보 S-06, 설정 S-10·S-12). reload로 다시 시도한다.
 * 실패를 화면 전체에 적용할지 일부에만 적용할지는 화면이 정한다. 늦게 온 이전 응답이나 화면을 떠난 뒤의 응답은 버린다.
 * load는 렌더마다 바뀌지 않는 함수여야 한다(모듈 함수 또는 useCallback).
 */
export function useApiData<T>(load: () => Promise<T>) {
  const [state, setState] = useState<ApiData<T>>({ status: 'loading' });
  const requestRef = useRef(0);
  const reload = useCallback(() => {
    const id = ++requestRef.current;
    setState({ status: 'loading' });
    load()
      .then(data => { if (requestRef.current === id) setState({ status: 'ready', data }); })
      .catch((cause: unknown) => { if (requestRef.current === id) setState({ status: 'error', kind: cause instanceof ApiError ? cause.kind : 'server' }); });
  }, [load]);

  useEffect(() => {
    reload();
    return () => { requestRef.current += 1; };
  }, [reload]);

  return { state, reload };
}
