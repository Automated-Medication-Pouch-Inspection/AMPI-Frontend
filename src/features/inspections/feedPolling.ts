import { ApiError, request } from '../../lib/api/client';
import { koreanDay } from '../../utils/formatDate';
import { toFeedCounts, toFeedPage, toFeedSnapshot, toUnconfirmedPage, type UnconfirmedPage } from './feedResponse';
import { addUnconfirmedPage, applyCounts, applyEvents, applySnapshot, getCountedDay, getFeed, getFeedCursor, getListedFirst, getNextUnconfirmedId, getOldestUnconfirmedAt, markFeedProblem, markFeedSynced, settleListed, type FeedProblem, type NewUnconfirmed } from './feedStore';

// 실시간 검수를 서버에 묻는 일. 스냅샷(지금 상태 전체)을 한 번 받고, 그 뒤로는 바뀐 것(이벤트)만 이어서 묻는다.
// 끊겼다가 돌아와도 마지막으로 반영한 순번부터 이어 받으므로 그사이의 변경이 빠지지 않는다.

/** 물어보는 간격. 백엔드 문서에 정해진 값이 없어 임시값이다(안건 S03-4). 가려진 탭에서도 알림이 울려야 하므로 멈추지 않는다. */
const POLL_MS = 3_000;
/** 실패가 이어지면 간격을 두 배씩 늘리되 이보다 길게 두지 않는다. */
const MAX_RETRY_MS = 15_000;
/** 이 시간 안에 답이 없으면 끊긴 것으로 본다. 오래 기다리면 멈춘 화면이 최신처럼 보인다. */
const TIMEOUT_MS = 10_000;
/** 서버가 허용하는 최대 개수 */
const PAGE_SIZE = 100;
/** 날짜가 바뀌었는데 서버의 기준일이 그대로면(이 컴퓨터의 시계가 빠르면) 이 간격으로만 다시 묻는다. */
const DAY_CHECK_MS = 60_000;

export interface FeedHandlers {
  /** 새로 미확인이 된 약포지가 있을 때. 처음 스냅샷에 이미 있던 건은 오지 않는다. */
  onUnconfirmed: (added: NewUnconfirmed[]) => void;
  /** 이 약국을 볼 수 없다고 할 때(다른 탭에서 약국을 바꿈, 소속 해제). 연결을 끊으면 signal이 취소된다. */
  onAccessLost: (signal: AbortSignal) => Promise<void>;
}

function problemOf(error: unknown): FeedProblem {
  switch (error instanceof ApiError ? error.kind : 'server') {
    case 'network': return navigator.onLine ? 'network' : 'offline';
    case 'unauthorized': return 'expired';
    case 'forbidden': case 'pharmacy-changed': case 'not-found': return 'forbidden';
    case 'invalid-response': return 'format';
    default: return 'server';
  }
}

/** 지금 연결의 "이전 미확인 더 받기". 연결이 없으면 null */
let loadMore: (() => Promise<void>) | null = null;

/** 이전 미확인을 더 받는다. 실패하면 오류를 던진다. */
export async function loadMoreUnconfirmed() { await loadMore?.(); }

/** 지금 연결의 "바로 묻기". 연결이 없으면 null */
let askFeed: (() => void) | null = null;

/** 다음 확인 시각을 기다리지 않고 바로 묻는다. 판정을 저장한 뒤 건수와 목록을 서버 값으로 맞출 때 쓴다. */
export function refreshFeed() { askFeed?.(); }

/** 한 약국의 실시간 검수를 연결한다. 돌려준 함수를 부르면 진행 중인 요청까지 취소하고, 늦게 온 응답은 반영하지 않는다. */
export function connectFeed(pharmacyId: string, { onUnconfirmed, onAccessLost }: FeedHandlers): () => void {
  const base = `/pharmacies/${encodeURIComponent(pharmacyId)}/inspection-feed`;
  const connection = new AbortController();
  const { signal } = connection;
  // 같은 약국으로 돌아왔으면(예: 약국 변경 화면에서 취소) 가진 값에서 이어 받는다.
  let needsSnapshot = getFeed().counts === null;
  let countsChanged = false;
  let countsAskedAt = 0;
  let running = false;
  /** 요청을 기다리는 중에 온라인이 되거나 탭이 다시 보였다. 그 요청이 끝나면 바로 다시 묻는다. */
  let askAgain = false;
  let failures = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  async function get<T>(path: string, convert: (body: unknown) => T): Promise<T> {
    const body = await request(`${base}/${path}`, { signal, timeoutMs: TIMEOUT_MS });
    if (signal.aborted) throw new ApiError('network', null);
    return convert(body);
  }

  const getOlderUnconfirmed = (afterId: string, limit: number) =>
    get(`unconfirmed?limit=${limit}&afterId=${encodeURIComponent(afterId)}`, body => toUnconfirmedPage(body, afterId));

  function notify(added: NewUnconfirmed[]) { if (added.length) onUnconfirmed(added); }

  /**
   * 스냅샷에는 미확인의 첫 페이지만 온다. 보고 있던 목록이 줄어들지 않게, 화면에 있던 가장 오래된 미확인까지 이어서 받는다.
   * 이미 판정된 건이 남지 않도록 가진 값을 쓰지 않고 새로 받는다. 받지 못하면 받은 만큼만 보인다. 새 이상을 알리는 일을 막지 않는다.
   */
  async function refillUnconfirmed(unconfirmed: UnconfirmedPage) {
    const shownSince = getOldestUnconfirmedAt();
    if (shownSince === null) return;
    try {
      while (unconfirmed.nextAfterId !== null && unconfirmed.items[unconfirmed.items.length - 1].capturedAt > shownSince) {
        const page = await getOlderUnconfirmed(unconfirmed.nextAfterId, PAGE_SIZE);
        if (!page.items.length) return;
        unconfirmed.items.push(...page.items);
        unconfirmed.nextAfterId = page.nextAfterId;
      }
    } catch (error) {
      if (signal.aborted) throw error;
    }
  }

  async function takeSnapshot() {
    const snapshot = await get(`snapshot?limit=${PAGE_SIZE}`, toFeedSnapshot);
    await refillUnconfirmed(snapshot.unconfirmed);
    needsSnapshot = countsChanged = false;
    countsAskedAt = Date.now();
    notify(applySnapshot(snapshot, PAGE_SIZE));
  }

  /** 바뀐 것을 모두 받아 반영한다. 순번이 어긋났거나(409) 읽을 수 없는 이벤트면 스냅샷부터 다시 받는다. */
  async function takeEvents() {
    const listed = getListedFirst();
    for (let hasMore = true; hasMore;) {
      const afterSeq = getFeedCursor();
      try {
        const page = await get(`events?afterSeq=${afterSeq}&limit=${PAGE_SIZE}`, body => toFeedPage(body, afterSeq));
        const applied = applyEvents(page);
        needsSnapshot ||= applied.needsSnapshot;
        countsChanged ||= applied.countsChanged;
        notify(applied.added);
        hasMore = page.hasMore;
      } catch (error) {
        if (!(error instanceof ApiError) || (error.kind !== 'conflict' && error.kind !== 'invalid-response')) throw error;
        needsSnapshot = true;
        return;
      }
    }
    settleListed(listed);
  }

  async function pull() {
    if (!needsSnapshot) await takeEvents();
    if (needsSnapshot) { await takeSnapshot(); return; }
    const newDay = koreanDay(new Date()) !== getCountedDay() && Date.now() - countsAskedAt > DAY_CHECK_MS;
    if (!countsChanged && !newDay) return;
    countsAskedAt = Date.now();
    applyCounts(await get('summary', toFeedCounts));
    countsChanged = false;
  }

  /** 요청은 항상 하나씩 보낸다. 앞의 요청이 끝난 뒤에 다음 시각을 정한다. */
  async function tick() {
    if (running || signal.aborted) return;
    running = true;
    askAgain = false;
    clearTimeout(timer);
    let delay = POLL_MS;
    try {
      await pull();
      failures = 0;
      markFeedSynced();
    } catch (error) {
      if (signal.aborted) return;
      const problem = problemOf(error);
      markFeedProblem(problem);
      // 로그인이 만료되면 멈춘다. 만료 창은 공통 요청이 이미 띄웠다.
      if (problem === 'expired') return;
      if (problem === 'forbidden') await onAccessLost(signal).catch(() => undefined);
      delay = Math.min(MAX_RETRY_MS, POLL_MS * 2 ** failures);
      failures += 1;
    } finally {
      running = false;
    }
    if (!signal.aborted) timer = setTimeout(() => void tick(), askAgain ? 0 : delay);
  }

  async function takeOlderUnconfirmed() {
    // 이미 가진 약포지만 온 페이지면 다음 페이지까지 받는다.
    for (let added = 0; !added;) {
      const afterId = getNextUnconfirmedId();
      if (afterId === null) return;
      const page = await getOlderUnconfirmed(afterId, 50);
      // 받는 동안 스냅샷이 목록을 새로 채웠으면 이 페이지는 이어지지 않는다.
      if (getNextUnconfirmedId() !== afterId) return;
      added = addUnconfirmedPage(page);
    }
  }

  function askNow() {
    askAgain = running;
    void tick();
  }
  const onOffline = () => markFeedProblem('offline');
  const onOnline = askNow;
  // 가려진 탭은 브라우저가 간격을 늘릴 수 있어, 다시 보이면 바로 묻는다.
  const onVisible = () => { if (document.visibilityState === 'visible') askNow(); };
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('online', onOnline);
  window.addEventListener('offline', onOffline);
  loadMore = takeOlderUnconfirmed;
  askFeed = askNow;
  void tick();
  return () => {
    connection.abort();
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', onVisible);
    window.removeEventListener('online', onOnline);
    window.removeEventListener('offline', onOffline);
    if (loadMore === takeOlderUnconfirmed) loadMore = null;
    if (askFeed === askNow) askFeed = null;
  };
}
