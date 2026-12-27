import { ApiError, request } from '../../lib/api/client';
import { serverMode } from '../../lib/api/mode';
import { getAuthState, subscribeAuth } from './sessionStore';

// 서버 모드에서 지금 고른 약국의 데이터를 묻는 요청(판정·이력). 약국이 바뀌거나 로그아웃하면 진행 중인 요청을 모두 끊는다.
// 늦게 온 답이 새 약국 화면에 섞이거나, 이전 로그인의 401이 새 로그인을 만료시키지 않게 한다.

let scope = { pharmacyId: null as string | null, connection: new AbortController() };

if (serverMode) {
  subscribeAuth(() => {
    const auth = getAuthState();
    const pharmacyId = auth.status === 'authenticated' ? auth.session.pharmacy?.id ?? null : null;
    if (pharmacyId === scope.pharmacyId) return;
    scope.connection.abort();
    scope = { pharmacyId, connection: new AbortController() };
  });
}

/** 요청을 보낸 뒤 약국이 바뀌었거나 로그아웃했다. 부른 화면은 이미 사라졌으므로 결과도 오류도 알리지 않는다. */
export class PharmacyLeftError extends Error {}

/** path는 약국 주소 뒤에 붙는다. 예: "inspections/ID" → /pharmacies/{약국}/inspections/ID */
export async function pharmacyRequest(path: string, options: Omit<RequestInit, 'signal'> = {}): Promise<unknown> {
  const { pharmacyId, connection: { signal } } = scope;
  if (!pharmacyId) throw new ApiError('forbidden', null);
  const answer = await request(`/pharmacies/${encodeURIComponent(pharmacyId)}/${path}`, { ...options, signal })
    .then(body => ({ body }), (error: unknown) => ({ error }));
  // 답이 왔더라도 그사이 약국이 바뀌었으면 쓰지 않는다.
  if (signal.aborted) throw new PharmacyLeftError();
  if ('error' in answer) throw answer.error;
  return answer.body;
}
