import { useEffect, useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

const STORAGE_KEY = 'medilux-scroll';
/** 이동한 화면의 내용이 늦게 불러와질 때 이전 위치로 돌아가기를 기다리는 시간. */
const RESTORE_WAIT_MS = 5000;

/** 새로고침해도 이어지도록 탭 안에만 둔다. 주소의 ?token= 같은 값이 남지 않게 경로와 기록 번호만 쓴다. */
function readPositions(): Map<string, number> {
  try {
    return new Map(JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? '[]') as [string, number][]);
  } catch {
    return new Map();
  }
}
const positions = readPositions();

/** 주소를 새로 입력해 들어온 경우에는 예전 위치로 돌리지 않는다. */
function isReturningLoad() {
  const entry = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
  return entry?.type === 'reload' || entry?.type === 'back_forward';
}

/** 내용이 다 뜰 때까지 기다리며 이전 위치로 돌린다. 그사이 사용자가 움직이면 그만둔다. */
function restoreScroll(top: number) {
  const inputs = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;
  const observer = new ResizeObserver(move);
  const timer = window.setTimeout(stop, RESTORE_WAIT_MS);
  function stop() {
    observer.disconnect();
    window.clearTimeout(timer);
    inputs.forEach(name => window.removeEventListener(name, stop));
  }
  function move() {
    window.scrollTo(0, top);
    if (document.documentElement.scrollHeight - window.innerHeight >= top) stop();
  }
  inputs.forEach(name => window.addEventListener(name, stop, { passive: true }));
  observer.observe(document.body);
  move();
  return stop;
}

function focusScreenTitle() {
  const title = document.querySelector<HTMLElement>('#main-content h1');
  if (title) title.tabIndex = -1;
  (title ?? document.getElementById('main-content'))?.focus({ preventScroll: true });
}

/**
 * 화면(경로)이 바뀌면 맨 위에서 시작하고 포커스를 화면 제목으로 옮긴다. 뒤로·앞으로 가기는 보던 위치로 돌아간다.
 * - 조회 조건처럼 ?뒤만 바뀌면 스크롤과 포커스를 그대로 둔다.
 * - 화면이 스스로 포커스를 옮기는 경우(S-03 미확인 목록)는 이 처리 뒤에 실행되어 그대로 적용된다.
 */
export function ScreenStart() {
  const { key, pathname, hash } = useLocation();
  const navigationType = useNavigationType();
  const entry = `${key} ${pathname}${hash ? '#' : ''}`;
  const entryRef = useRef(entry);
  const pathRef = useRef<string | null>(null);

  useEffect(() => {
    history.scrollRestoration = 'manual';
    const record = () => { positions.set(entryRef.current, window.scrollY); };
    const save = () => {
      try { sessionStorage.setItem(STORAGE_KEY, JSON.stringify([...positions])); } catch { /* 저장소를 못 쓰면 새로고침 때만 맨 위에서 시작한다. */ }
    };
    window.addEventListener('scroll', record, { passive: true });
    window.addEventListener('pagehide', save);
    return () => {
      window.removeEventListener('scroll', record);
      window.removeEventListener('pagehide', save);
    };
  }, []);

  useLayoutEffect(() => {
    const firstLoad = pathRef.current === null;
    const samePath = pathRef.current === pathname;
    entryRef.current = entry;
    pathRef.current = pathname;

    if (!firstLoad && !samePath) focusScreenTitle();
    const saved = navigationType === 'POP' && (!firstLoad || isReturningLoad()) ? positions.get(entry) : undefined;
    if (saved !== undefined) return restoreScroll(saved);
    if (!firstLoad && !samePath) window.scrollTo(0, 0);
    positions.set(entry, window.scrollY);
  }, [entry, pathname, navigationType]);

  return null;
}
