import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, type ApiErrorKind } from '../../lib/api/client';

export type InfoState<T> = { status: 'loading' } | { status: 'error'; kind: ApiErrorKind } | { status: 'ready'; data: T };

/**
 * 장비 정보(버전·마지막 촬영) 요청. 실패해도 장비 연결 상태는 실시간 저장소에서 계속 보여 주므로,
 * 화면 전체를 막지 않고 이 값만 실패로 표시한다. 늦게 온 이전 응답이나 화면을 떠난 뒤의 응답은 버린다.
 */
export function useDeviceInfo<T>(load: () => Promise<T>) {
  const [state, setState] = useState<InfoState<T>>({ status: 'loading' });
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
