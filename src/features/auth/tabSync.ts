// 같은 브라우저의 탭들은 로그인 쿠키 하나를 함께 쓴다. 한 탭이 다른 탭의 로그인을 끝내지 않도록 시각 세 개만 localStorage로 나눈다.
// 누구의 로그인인지, 무엇을 했는지는 적지 않는다. 저장소를 쓸 수 없으면 탭마다 따로 동작한다.

const ACTIVITY_KEY = 'medilux.lastActivity';
const SIGN_IN_KEY = 'medilux.lastSignIn';
const LEFT_KEY = 'medilux.leftAt';
/** 마우스를 움직일 때마다 쓰지 않도록 이 간격으로만 적는다. */
const WRITE_EVERY_MS = 1_000;

let writtenAt = 0;

function read(key: string) {
  try { return localStorage.getItem(key); } catch { return null; }
}

function write(key: string, value: number) {
  try { localStorage.setItem(key, String(value)); } catch { /* 이 탭에서만 적용한다 */ }
}

/** 이 탭을 썼다고 다른 탭에 알린다. */
export function shareActivity(at: number) {
  if (Math.abs(at - writtenAt) < WRITE_EVERY_MS) return;
  writtenAt = at;
  write(ACTIVITY_KEY, at);
}

/** 적어 둔 시각. 컴퓨터 시계가 뒤로 가서 지금보다 나중으로 적힌 값은 쓰지 않는다(로그아웃이 미뤄지지 않게). */
function readTime(key: string, now: number) {
  const at = Number(read(key));
  return at <= now ? at : 0;
}

/** 어느 탭에서든 마지막으로 쓴 시각 */
export const lastSharedActivity = (now: number) => readTime(ACTIVITY_KEY, now);

/** 뒤로 가기로 로그인 화면에 나온 때를 적는다. 돌아가거나 로그아웃하면 null로 지운다. 로그아웃하기 전에 탭을 닫으면 남는다. */
export function shareLeft(at: number | null) {
  if (at !== null) { write(LEFT_KEY, at); return; }
  try { localStorage.removeItem(LEFT_KEY); } catch { /* 적지도 못했다 */ }
}

/** 로그인 화면에 나온 뒤로 어느 탭에서도 쓰지 않았으면 나온 때. 그사이 썼거나 나온 적이 없으면 null */
export function leftUnused(now: number) {
  const at = readTime(LEFT_KEY, now);
  return at && lastSharedActivity(now) <= at ? at : null;
}

/** 새로 로그인했다고 다른 탭에 알린다. */
export function shareSignIn() { write(SIGN_IN_KEY, Date.now()); }

/** 마지막으로 로그인한 때를 나타내는 값. 바뀌었으면 그사이 새로 로그인한 것이다. */
export const lastSignIn = () => read(SIGN_IN_KEY);

/** 다른 탭에서 새로 로그인하면 부른다(storage 이벤트는 바꾼 탭에는 오지 않는다). */
export function onSignInElsewhere(listener: () => void) {
  window.addEventListener('storage', event => { if (event.key === SIGN_IN_KEY && event.newValue) listener(); });
}
