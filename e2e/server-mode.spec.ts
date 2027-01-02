import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page, Route } from '@playwright/test';
import { brandLink, expect, openUserMenu, stillSignedIn, test } from './fixtures';
import { fail, fakeServer, feedOf, PASSWORD, ph1, ph2, popup, signIn, type FakeServer } from './serverFixtures';

// 서버 모드(VITE_API_MODE=server)의 로그인·복원·약국 선택·로그아웃과 연결 전 화면.
// 백엔드 응답은 serverFixtures.ts가 흉내 낸다. 실제 서버로 확인한 결과를 대신하지 않는다. 실시간 검수는 server-live.spec.ts가 다룬다.

test.use({ signedIn: false, allowedConsole: ['Failed to load resource'] });

const pendingTitle = (page: Page, title: string) => expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();

test('약국이 한 곳이면 바로 들어가고, 새로고침해도 유지되고, 로그아웃하면 끝난다', async ({ page }) => {
  const server = await fakeServer(page);
  await signIn(page);
  await expect(page).toHaveURL(/\/live$/);
  await expect(page.getByTestId('topbar-pharmacy')).toHaveText('시험약국');
  expect(server.calls.find(call => call.method === 'POST')).toEqual({
    method: 'POST', path: '/api/v1/auth/session', search: '', body: { email: 'tester@example.com', password: PASSWORD }, contentType: 'application/json',
  });

  await page.reload();
  await expect(page.getByTestId('topbar-pharmacy')).toHaveText('시험약국');

  // 비밀번호와 로그인 정보를 브라우저 저장소에 남기지 않는다.
  const stored = await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]));
  expect(stored).not.toContain('tester@example.com');
  expect(stored).not.toContain(PASSWORD);

  await openUserMenu(page);
  await page.getByRole('menuitem', { name: '로그아웃' }).click();
  await expect(page.getByTestId('login-reason')).toHaveText('로그아웃했습니다.');
  await expect(page.getByTestId('logout-failed')).toHaveCount(0);
  await expect.poll(() => server.signedIn).toBe(false);
  await page.goto('/history');
  await expect(page).toHaveURL(/\/login$/);
});

test('약국이 여러 곳이면 고르고, 고른 약국이 새로고침 뒤에도 남는다', async ({ page }) => {
  const server = await fakeServer(page, { pharmacies: [ph1, ph2] });
  await signIn(page);
  await expect(page).toHaveURL(/\/select-pharmacy$/);
  await page.getByRole('button', { name: '둘째약국' }).click();
  await expect(page.getByTestId('topbar-pharmacy')).toHaveText('둘째약국');
  expect(server.calls.find(call => call.method === 'PUT')?.body).toEqual({ pharmacyId: ph2.id });
  await page.reload();
  await expect(page.getByTestId('topbar-pharmacy')).toHaveText('둘째약국');
});

test('약국 선택이 거절되면 이유를 구분해 알린다', async ({ page }) => {
  const server = await fakeServer(page, { pharmacies: [ph1, ph2] });
  await signIn(page);
  server.override['PUT /api/v1/auth/session/pharmacy'] = route => fail(route, 403, 'pharmacy_access_denied');
  await page.getByRole('button', { name: '둘째약국' }).click();
  await expect(page.getByTestId('pharmacy-error')).toContainText('접근할 권한이 없습니다');
  server.override['PUT /api/v1/auth/session/pharmacy'] = route => fail(route, 403, 'untrusted_origin');
  await page.getByRole('button', { name: '둘째약국' }).click();
  await expect(page.getByTestId('pharmacy-error')).toContainText('허용되지 않은 웹 주소');
});

const loginFailures: [string, (route: Route) => Promise<void>, string][] = [
  ['401', route => fail(route, 401, 'invalid_credentials'), '이메일 또는 비밀번호가 올바르지 않습니다'],
  ['403 허용되지 않은 주소', route => fail(route, 403, 'untrusted_origin'), '계정 문제가 아닙니다'],
  ['422', route => fail(route, 422, [{ type: 'value_error', loc: ['body', 'email'], msg: 'invalid' }]), '형식을 받아들이지 않았습니다'],
  ['503', route => fail(route, 503, 'database_not_configured'), '서버 오류로 로그인하지 못했습니다'],
  ['200이지만 화면 HTML', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>AMPI</title>' }), '서버 오류로 로그인하지 못했습니다'],
  ['200이지만 형식이 다름', route => route.fulfill({ json: { user: null } }), '서버 오류로 로그인하지 못했습니다'],
  ['연결 끊김', route => route.abort(), '네트워크 연결이 끊겨'],
];
for (const [name, respond, message] of loginFailures) {
  test(`로그인 실패 안내: ${name}`, async ({ page }) => {
    const server = await fakeServer(page);
    server.override['POST /api/v1/auth/session'] = respond;
    await signIn(page);
    await expect(page.getByTestId('login-error')).toContainText(message);
    await expect(page).toHaveURL(/\/login$/);
  });
}

test('로그인 상태를 확인하지 못하면 로그아웃으로 다루지 않고 다시 시도하게 한다', async ({ page }) => {
  const server = await fakeServer(page);
  server.signedIn = true;
  server.selected = ph1.id;
  server.override['GET /api/v1/auth/session'] = route => fail(route, 500, 'internal');
  await page.goto('/live');
  await expect(page.getByText('로그인 상태를 확인하지 못했습니다')).toBeVisible();
  server.override = {};
  await page.getByRole('button', { name: '다시 시도' }).click();
  await expect(page.getByTestId('topbar-pharmacy')).toHaveText('시험약국');
});

test('서버에 로그아웃이 닿지 않으면 알리고 다시 시도한다', async ({ page }) => {
  const server = await fakeServer(page);
  await signIn(page);
  await expect(page.getByTestId('topbar-pharmacy')).toBeVisible();
  server.override['POST /api/v1/auth/logout'] = route => route.abort();
  await openUserMenu(page);
  await page.getByRole('menuitem', { name: '로그아웃' }).click();
  await expect(page.getByTestId('logout-failed')).toContainText('서버에서 로그아웃하지 못했습니다');
  server.override = {};
  await page.getByRole('button', { name: '로그아웃 다시 시도' }).press('Enter');
  await expect(page.getByTestId('logout-failed')).toHaveCount(0);
  await expect(page.getByLabel('이메일')).toBeFocused();
  await expect(page.getByTestId('login-reason')).toHaveText('로그아웃했습니다.');
  expect(server.signedIn).toBe(false);
});

test('로그아웃이 끝나기 전에 다시 로그인하면 로그아웃을 먼저 기다린다', async ({ page }) => {
  const server = await fakeServer(page);
  await signIn(page);
  await expect(page.getByTestId('topbar-pharmacy')).toBeVisible();
  let finishLogout = () => {};
  const held = new Promise<void>(resolve => { finishLogout = resolve; });
  server.override['POST /api/v1/auth/logout'] = async route => { await held; server.signedIn = false; await route.fulfill({ status: 204 }); };
  await openUserMenu(page);
  await page.getByRole('menuitem', { name: '로그아웃' }).click();
  await page.getByLabel('이메일').fill('tester@example.com');
  await page.getByLabel('비밀번호', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: '로그인', exact: true }).click();
  await expect(page.getByRole('button', { name: '로그인 중…' })).toBeVisible();
  const logins = () => server.calls.filter(call => call.method === 'POST' && call.path === '/api/v1/auth/session').length;
  expect(logins()).toBe(1);
  finishLogout();
  await expect(page.getByTestId('topbar-pharmacy')).toBeVisible();
  expect(logins()).toBe(2);
  expect(server.signedIn).toBe(true);
});

/** 로그아웃이 서버에 닿지 않아 경고가 뜬 로그인 화면까지 간다. */
async function failLogout(page: Page) {
  const server = await fakeServer(page);
  await signIn(page);
  await expect(page.getByTestId('topbar-pharmacy')).toBeVisible();
  server.override['POST /api/v1/auth/logout'] = route => route.abort();
  await openUserMenu(page);
  await page.getByRole('menuitem', { name: '로그아웃' }).click();
  await expect(page.getByTestId('logout-failed')).toBeVisible();
  server.override = {};
  return server;
}

test('로그아웃하지 못한 뒤 네트워크가 다시 연결되면 스스로 로그아웃한다', async ({ page, context }) => {
  const server = await failLogout(page);
  await context.setOffline(true);
  await context.setOffline(false);
  await expect(page.getByTestId('logout-failed')).toHaveCount(0);
  expect(server.signedIn).toBe(false);
});

test('다시 로그인하는 중에는 로그아웃을 다시 시도하지 않는다', async ({ page }) => {
  const server = await failLogout(page);
  let finishLogin = () => {};
  const held = new Promise<void>(resolve => { finishLogin = resolve; });
  await page.route('**/api/v1/auth/session', async route => {
    if (route.request().method() === 'POST') await held;
    await route.fallback();
  });
  await page.getByLabel('이메일').fill('tester@example.com');
  await page.getByLabel('비밀번호', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: '로그인', exact: true }).click();
  await expect(page.getByRole('button', { name: '로그인 중…' })).toBeVisible();
  const logouts = () => server.calls.filter(call => call.path === '/api/v1/auth/logout').length;
  const before = logouts();
  await page.getByRole('button', { name: '로그아웃 다시 시도' }).click({ force: true });
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  finishLogin();
  await expect(page.getByTestId('topbar-pharmacy')).toBeVisible();
  expect(logouts()).toBe(before);
  expect(server.signedIn).toBe(true);
});

test('서버가 답하지 않으면 기다리기를 끝내고 다시 시도하게 한다', async ({ page }) => {
  await page.clock.install();
  const server = await fakeServer(page);
  server.override['GET /api/v1/auth/session'] = () => new Promise(() => {});
  await page.goto('/live');
  await expect(page.getByText('로그인 상태를 확인하는 중…')).toBeVisible();
  await page.clock.fastForward(30_000);
  await expect(page.getByText('로그인 상태를 확인하지 못했습니다')).toBeVisible();
});

test.describe('탭 두 개가 로그인을 함께 쓸 때', () => {
  const MINUTE = 60_000;
  const pharmacyName = (tab: Page) => tab.getByTestId('topbar-pharmacy');
  const idleWarning = (tab: Page) => tab.getByTestId('idle-warning');

  /** 두 탭을 모두 실시간 검수 화면으로 연다. 시계는 두 탭이 함께 쓴다. */
  async function openTwoTabs(page: Page, pharmacies = [ph1]) {
    await page.clock.install();
    const server = await fakeServer(page.context(), { pharmacies });
    await signIn(page);
    if (pharmacies.length > 1) await page.getByRole('button', { name: pharmacies[0].name }).click();
    await expect(pharmacyName(page)).toHaveText(pharmacies[0].name);
    const other = await page.context().newPage();
    await other.goto('/live');
    await expect(pharmacyName(other)).toHaveText(pharmacies[0].name);
    return { server, other };
  }
  async function signInAgain(tab: Page, email = 'tester@example.com') {
    await tab.getByLabel('이메일').fill(email);
    await tab.getByLabel('비밀번호', { exact: true }).fill(PASSWORD);
    await tab.getByRole('button', { name: '로그인', exact: true }).click();
    await expect(pharmacyName(tab)).toBeVisible();
  }
  async function signOut(tab: Page) {
    await openUserMenu(tab);
    await tab.getByRole('menuitem', { name: '로그아웃' }).click();
  }

  test('한 탭을 쓰고 있으면 가만히 둔 탭이 로그아웃하지 않는다', async ({ page }) => {
    const { server, other } = await openTwoTabs(page);
    for (let i = 0; i < 3; i++) {
      await page.clock.fastForward(8 * MINUTE);
      await page.mouse.move(100 + i * 10, 100);
      await page.clock.fastForward(1_000);
    }
    await page.waitForTimeout(300);
    await expect(idleWarning(other)).toHaveCount(0);
    await expect(pharmacyName(other)).toBeVisible();
    await expect(pharmacyName(page)).toBeVisible();
    expect(server.signedIn).toBe(true);
  });

  test('한 탭에서 "계속 사용"을 누르면 다른 탭의 경고도 닫히고, 모두 쓰지 않으면 로그아웃한다', async ({ page }) => {
    const { server, other } = await openTwoTabs(page);
    await page.clock.fastForward(14.5 * MINUTE);
    await expect(idleWarning(page)).toBeVisible();
    await expect(idleWarning(other)).toBeVisible();
    await page.getByRole('button', { name: '계속 사용' }).click();
    await page.clock.fastForward(1_000);
    await expect(idleWarning(other)).toBeHidden();
    await page.clock.fastForward(MINUTE);
    await expect(pharmacyName(other)).toBeVisible();
    expect(server.signedIn).toBe(true);
    await page.clock.fastForward(15 * MINUTE);
    await expect(page.getByTestId('login-reason')).toContainText('자동으로 로그아웃했습니다');
    await expect(other.getByTestId('login-reason')).toContainText('자동으로 로그아웃했습니다');
    expect(server.signedIn).toBe(false);
  });

  test('만료된 뒤 한 탭에서 다시 로그인했으면, 다른 탭의 "다시 로그인"이 그 로그인을 끝내지 않는다', async ({ page }) => {
    const { server, other } = await openTwoTabs(page);
    server.signedIn = false;
    await page.clock.fastForward(3_000);
    await expect(page.getByTestId('session-expired')).toBeVisible();
    await expect(other.getByTestId('session-expired')).toBeVisible();
    await page.getByRole('button', { name: '다시 로그인' }).click();
    await signInAgain(page);
    await other.getByRole('button', { name: '다시 로그인' }).click();
    await expect(other.getByTestId('login-reason')).toContainText('로그인이 만료됐습니다');
    await other.waitForTimeout(300);
    expect(server.signedIn).toBe(true);
  });

  /** 로그인 화면을 열어 둔 탭(other)과 로그인한 탭(page) */
  async function openWithLoginTab(page: Page) {
    await page.clock.install();
    const server = await fakeServer(page.context());
    const other = await page.context().newPage();
    await other.goto('/login');
    await expect(other.getByLabel('이메일')).toBeVisible();
    await signIn(page);
    await expect(pharmacyName(page)).toBeVisible();
    return { server, other };
  }

  for (const [name, readable] of [
    ['다른 탭에서 다른 사람이 로그인하면, 열려 있던 탭은 만료로 알리고 그 로그인을 끝내지 않는다', true],
    ['다른 탭에서 로그인한 사람을 확인하지 못하면, 열려 있던 탭을 이어 쓰지 않는다', false],
  ] as const) {
    test(name, async ({ page }) => {
      const { server, other } = await openWithLoginTab(page);
      if (!readable) server.override['GET /api/v1/auth/session'] = route => route.abort();
      await signInAgain(other, 'second@example.com');
      await expect(page.getByTestId('session-expired')).toBeVisible();
      await expect(page.getByTestId('feed-problem')).toContainText('로그인이 만료돼');
      await expect(other.getByTestId('session-expired')).toHaveCount(0);
      await page.getByRole('button', { name: '다시 로그인' }).click();
      await expect(page.getByTestId('login-reason')).toContainText('로그인이 만료됐습니다');
      await page.waitForTimeout(300);
      expect(server.signedIn).toBe(true);
    });
  }

  test('다른 탭에서 같은 사람이 다시 로그인하면, 열려 있던 탭을 그대로 쓴다', async ({ page }) => {
    const { server, other } = await openWithLoginTab(page);
    const asked = () => server.calls.filter(call => call.method === 'GET' && call.path === '/api/v1/auth/session').length;
    const before = asked();
    await signInAgain(other);
    await expect.poll(asked).toBeGreaterThan(before);
    await page.clock.fastForward(3_000);
    await page.waitForTimeout(300);
    await expect(page.getByTestId('session-expired')).toHaveCount(0);
    await expect(pharmacyName(page)).toBeVisible();
  });

  test('뒤로 가기로 로그인 화면에 나온 탭은, 다른 탭을 쓰고 있으면 로그아웃하지 않는다', async ({ page }) => {
    const { server, other } = await openTwoTabs(page);
    await page.goBack();
    await expect(stillSignedIn(page)).toContainText('뒤 자동으로 로그아웃됩니다');
    await page.clock.fastForward(5_000);
    await other.mouse.move(100, 100);
    await page.clock.fastForward(5 * MINUTE);
    await expect(stillSignedIn(page)).toContainText('다른 탭에서 쓰고 있어');
    await expect(pharmacyName(other)).toBeVisible();
    expect(server.signedIn).toBe(true);
    // 그 탭도 쓰지 않으면 평소처럼 자동으로 로그아웃한다.
    await page.clock.fastForward(15 * MINUTE);
    await expect(page.getByTestId('login-reason')).toBeVisible();
    await expect.poll(() => server.signedIn).toBe(false);
  });

  test('뒤로 가기로 로그인 화면에 나온 사이 다른 탭에서 다른 사람이 로그인하면, 그 로그인을 끝내지 않는다', async ({ page }) => {
    const { server, other } = await openWithLoginTab(page);
    await page.goBack();
    await expect(stillSignedIn(page)).toBeVisible();
    await signInAgain(other, 'second@example.com');
    await expect(stillSignedIn(page)).toHaveCount(0);
    await expect(page.getByLabel('이메일')).toBeVisible();
    await page.clock.fastForward(MINUTE);
    await page.waitForTimeout(300);
    expect(server.signedIn).toBe(true);
    expect(server.calls.filter(call => call.path === '/api/v1/auth/logout')).toEqual([]);
  });

  test('로그아웃한 뒤 뒤로 가기로 나온 로그인 화면은, 다른 탭에서 로그인한 뒤 새로고침해도 그 로그인을 끝내려 하지 않는다', async ({ page }) => {
    const { other } = await openWithLoginTab(page);
    await signOut(page);
    await expect(page.getByTestId('login-reason')).toBeVisible();
    await page.goBack();
    await expect(page.getByTestId('login-reason')).toHaveCount(0);
    await signInAgain(other, 'second@example.com');
    await page.reload();
    await expect(page.getByTestId('user-menu')).toHaveAttribute('aria-label', /둘째약사/);
  });

  test('로그아웃하지 못한 탭은 다른 탭에서 새로 로그인하면 다시 시도하지 않는다', async ({ page }) => {
    const { server, other } = await openTwoTabs(page);
    server.override['POST /api/v1/auth/logout'] = route => route.abort();
    await signOut(page);
    await expect(page.getByTestId('logout-failed')).toBeVisible();
    server.override = {};
    await signOut(other);
    await expect(other.getByTestId('login-reason')).toBeVisible();
    await expect.poll(() => server.signedIn).toBe(false);
    await signInAgain(other);
    await expect(page.getByTestId('logout-failed')).toHaveCount(0);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await page.waitForTimeout(300);
    expect(server.signedIn).toBe(true);
  });

  test('다른 탭이 약국을 바꿨어도, 약국 선택 화면에서 누른 약국이 열린다', async ({ page }) => {
    const { server, other } = await openTwoTabs(page, [ph1, ph2]);
    await openUserMenu(page);
    await page.getByRole('menuitem', { name: '약국 변경' }).click();
    await expect(page.getByRole('button', { name: ph1.name })).toContainText('지금 선택됨');
    await openUserMenu(other);
    await other.getByRole('menuitem', { name: '약국 변경' }).click();
    await other.getByRole('button', { name: ph2.name }).click();
    await expect(pharmacyName(other)).toHaveText(ph2.name);
    await page.getByRole('button', { name: ph1.name }).click();
    await expect(pharmacyName(page)).toHaveText(ph1.name);
    await page.clock.fastForward(3_000);
    await expect(pharmacyName(other)).toHaveText(ph1.name);
    await expect(pharmacyName(page)).toHaveText(ph1.name);
    expect(server.selected).toBe(ph1.id);
  });
});

// ── 답을 기다리는 사이 로그인이나 화면이 바뀐 경우 ──

const PUT_PHARMACY = 'PUT /api/v1/auth/session/pharmacy';
const GET_SESSION = 'GET /api/v1/auth/session';
const POST_SESSION = 'POST /api/v1/auth/session';
const people = {
  first: { id: 'u-1', name: '시험약사', email: 'tester@example.com', role: 'manager' },
  second: { id: 'u-2', name: '둘째약사', email: 'second@example.com', role: 'manager' },
};
const sessionOf = (person: keyof typeof people, pharmacy: typeof ph1 | null, pharmacies = [ph1, ph2]) => ({ json: { user: people[person], pharmacies, pharmacy } });

/** 다음 요청 하나를 붙잡는다. 답은 요청이 닿은 순간에 정하고(그때의 로그인에 대한 답), answer를 부르면 보낸다. */
function holdNext(server: FakeServer, key: string, make: () => { status?: number; json: unknown }) {
  let release!: () => void, reached!: () => void, sent!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const arrived = new Promise<void>(resolve => { reached = resolve; });
  const done = new Promise<void>(resolve => { sent = resolve; });
  server.override[key] = async route => {
    delete server.override[key];
    const response = make();
    reached();
    await gate;
    await route.fulfill(response).catch(() => undefined);
    sent();
  };
  return { arrived, answer: async (page: Page) => { release(); await done; await page.waitForTimeout(400); } };
}
async function fillLogin(page: Page, email = 'tester@example.com') {
  await page.getByLabel('이메일').fill(email);
  await page.getByLabel('비밀번호', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: '로그인', exact: true }).click();
}
const pharmacyButton = (page: Page, pharmacy: typeof ph1) => page.getByRole('button', { name: pharmacy.name });
const topPharmacy = (page: Page) => page.getByTestId('topbar-pharmacy');
const expiredDialog = (page: Page) => page.getByTestId('session-expired');
/** aria-disabled여도 누른다(Playwright는 풀릴 때까지 기다린다). */
const press = (target: Locator) => target.click({ force: true });
async function chooseMenu(page: Page, name: string) {
  await openUserMenu(page);
  await page.getByRole('menuitem', { name }).click();
}

test.describe('약국을 고르는 답이 늦게 올 때', () => {
  /** 약국을 누르고 답이 오기 전에 "다른 계정으로 로그인"으로 나간다. */
  async function leaveWhileChoosing(page: Page, make: () => { status?: number; json: unknown }) {
    const server = await fakeServer(page, { pharmacies: [ph1, ph2] });
    await signIn(page);
    const put = holdNext(server, PUT_PHARMACY, make);
    await pharmacyButton(page, ph1).click();
    await put.arrived;
    await page.getByRole('button', { name: '다른 계정으로 로그인' }).click();
    await expect(page.getByTestId('login-reason')).toHaveText('로그아웃했습니다.');
    return put;
  }

  test('로그아웃했으면 앞사람의 화면을 다시 열지 않는다', async ({ page }) => {
    const put = await leaveWhileChoosing(page, () => sessionOf('first', ph1));
    await put.answer(page);
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByLabel('이메일')).toBeVisible();
  });

  test('다른 사람이 로그인해 같은 약국을 골랐으면 앞사람 이름으로 바뀌지 않는다', async ({ page }) => {
    const put = await leaveWhileChoosing(page, () => sessionOf('first', ph1));
    await fillLogin(page, 'second@example.com');
    await pharmacyButton(page, ph1).click();
    await expect(topPharmacy(page)).toHaveText(ph1.name);
    await put.answer(page);
    await expect(page.getByTestId('user-menu')).toHaveAttribute('aria-label', /둘째약사/);
  });

  test('앞사람의 요청이 만료(401)로 끝나도, 새로 로그인한 사람은 그대로 쓴다', async ({ page }) => {
    const put = await leaveWhileChoosing(page, () => ({ status: 401, json: { detail: 'authentication_required' } }));
    await fillLogin(page, 'second@example.com');
    await expect(page.getByText('둘째약사님은')).toBeVisible();
    await put.answer(page);
    await expect(page.getByText('둘째약사님은')).toBeVisible();
    await expect(expiredDialog(page)).toHaveCount(0);
  });

  /** 시험약국을 쓰다가 약국 변경 화면에서 둘째약국을 누르고, 답은 붙잡아 둔다. */
  async function changing(page: Page, make: (server: FakeServer) => { status?: number; json: unknown }) {
    const server = await fakeServer(page.context(), { pharmacies: [ph1, ph2] });
    await signIn(page);
    await pharmacyButton(page, ph1).click();
    await expect(topPharmacy(page)).toHaveText(ph1.name);
    await page.getByRole('link', { name: '검수 이력', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('검수 이력');
    await chooseMenu(page, '약국 변경');
    const put = holdNext(server, PUT_PHARMACY, () => make(server));
    await pharmacyButton(page, ph2).click();
    await put.arrived;
    return { server, put };
  }

  test('바꾸는 중에는 돌아가지 않고 이유를 알린 뒤, 끝나면 고른 약국으로 들어간다', async ({ page }) => {
    const { put } = await changing(page, server => { server.selected = ph2.id; return sessionOf('first', ph2); });
    const back = page.getByRole('button', { name: '선택하지 않고 돌아가기' });
    await expect(back).toHaveAttribute('aria-disabled', 'true');
    await expect(page.getByTestId('pharmacy-busy')).toHaveCount(0);
    await back.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('pharmacy-busy')).toContainText('약국을 바꾸는 중');
    await expect(page).toHaveURL(/\/select-pharmacy$/);
    await put.answer(page);
    await expect(topPharmacy(page)).toHaveText(ph2.name);
    await expect(page).toHaveURL(/\/history/);
  });

  test('바꾸지 못했으면 이유를 알리고 다시 돌아갈 수 있다', async ({ page }) => {
    const { put } = await changing(page, () => ({ status: 500, json: { detail: 'internal' } }));
    await press(page.getByRole('button', { name: '선택하지 않고 돌아가기' }));
    await expect(page.getByTestId('pharmacy-busy')).toBeVisible();
    await put.answer(page);
    await expect(page.getByTestId('pharmacy-error')).toBeVisible();
    await expect(page.getByTestId('pharmacy-busy')).toHaveCount(0);
    await page.getByRole('button', { name: '선택하지 않고 돌아가기' }).click();
    await expect(page).toHaveURL(/\/history/);
    await expect(topPharmacy(page)).toHaveText(ph1.name);
  });

  test('바꾸는 중에 상단의 AMPI를 눌러도 나가지 않고 이유를 알린 뒤, 끝나면 고른 약국으로 들어간다', async ({ page }) => {
    const { put } = await changing(page, server => { server.selected = ph2.id; return sessionOf('first', ph2); });
    await brandLink(page).click();
    await expect(page.getByTestId('pharmacy-busy')).toContainText('약국을 바꾸는 중');
    await expect(page).toHaveURL(/\/select-pharmacy$/);
    await put.answer(page);
    await expect(topPharmacy(page)).toHaveText(ph2.name);
    await expect(page).toHaveURL(/\/history/);
  });

  test('바꾸지 못했으면 상단의 AMPI로 나갈 수 있다', async ({ page }) => {
    const { put } = await changing(page, () => ({ status: 500, json: { detail: 'internal' } }));
    await brandLink(page).click();
    await put.answer(page);
    await expect(page.getByTestId('pharmacy-error')).toBeVisible();
    await expect(page.getByTestId('pharmacy-busy')).toHaveCount(0);
    await brandLink(page).click();
    await expect(page).toHaveURL(/\/live$/);
    await expect(topPharmacy(page)).toHaveText(ph1.name);
  });

  test('브라우저의 뒤로 가기로 나갔으면 보던 화면에 두고, 약국이 바뀐 것은 알린다', async ({ page }) => {
    const { put } = await changing(page, server => { server.selected = ph2.id; return sessionOf('first', ph2); });
    await page.goBack();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('검수 이력');
    await put.answer(page);
    await expect(topPharmacy(page)).toHaveText(ph2.name);
    await expect(page.locator('.flash-notice')).toContainText('약국이 바뀌어');
    await expect(page.locator('.flash-notice')).not.toContainText('다른 탭');
    await expect(page).toHaveURL(/\/history/);
  });

  for (const [name, make] of [
    ['앞사람', () => sessionOf('first', ph2)],
    ['새로 로그인한 사람', () => sessionOf('second', ph2)],
  ] as const) {
    test(`그사이 다른 탭에서 다른 사람이 로그인했으면, ${name}의 답이 와도 만료로 둔다`, async ({ page }) => {
      const { server, put } = await changing(page, make);
      const other = await page.context().newPage();
      await other.goto('/login');
      await expect(topPharmacy(other)).toBeVisible();
      await chooseMenu(other, '로그아웃');
      // 이 탭이 새 로그인을 확인하기 전에 답이 오게, 확인하는 답을 먼저 붙잡는다.
      const check = holdNext(server, GET_SESSION, () => sessionOf('second', null));
      await fillLogin(other, 'second@example.com');
      await expect(other.getByText('둘째약사님은')).toBeVisible();
      await check.arrived;
      if (name === '앞사람') await check.answer(page);
      await put.answer(page);
      if (name !== '앞사람') await check.answer(page);
      await expect(expiredDialog(page)).toBeVisible();
      await expect(page).toHaveURL(/\/select-pharmacy$/);
    });
  }
});

test.describe('로그인 상태를 묻는 답이 늦게 올 때', () => {
  /** 두 탭을 열고 다른 탭에서 로그아웃한다. 이 탭은 아직 모른다. */
  async function openAndSignOutElsewhere(page: Page) {
    const server = await fakeServer(page.context());
    await signIn(page);
    await expect(topPharmacy(page)).toHaveText(ph1.name);
    const other = await page.context().newPage();
    await other.goto('/live');
    await chooseMenu(other, '로그아웃');
    await expect(other.getByTestId('login-reason')).toBeVisible();
    await expect.poll(() => server.signedIn).toBe(false);
    return { server, other };
  }

  test('새로고침하는 사이 다른 탭에서 다른 사람이 로그인했으면 앞사람 이름으로 열지 않는다', async ({ page }) => {
    const { server, other } = await openAndSignOutElsewhere(page);
    const get = holdNext(server, GET_SESSION, () => sessionOf('first', ph1, [ph1]));
    await page.reload({ waitUntil: 'commit' });
    await get.arrived;
    await fillLogin(other, 'second@example.com');
    await expect(topPharmacy(other)).toBeVisible();
    await get.answer(page);
    await expect(page.getByTestId('user-menu')).toHaveAttribute('aria-label', /둘째약사/);
    await expect(expiredDialog(page)).toHaveCount(0);
  });

  for (const [name, make] of [
    ['다른 사람', () => sessionOf('second', ph1, [ph1])],
    ['만료(401)', () => ({ status: 401, json: { detail: 'authentication_required' } })],
    ['서버 오류', () => ({ status: 500, json: { detail: 'internal' } })],
  ] as const) {
    test(`이 탭에서 다시 로그인한 뒤 앞선 확인의 답이 와도(${name}) 만료로 알리지 않는다`, async ({ page }) => {
      const { server, other } = await openAndSignOutElsewhere(page);
      const get = holdNext(server, GET_SESSION, make);
      await fillLogin(other, 'second@example.com');
      await get.arrived;
      // 다시 로그인하는 동안 실시간 검수가 먼저 만료를 알리지 않게 바로 나간다.
      await chooseMenu(page, '로그아웃');
      await fillLogin(page);
      await expect(topPharmacy(page)).toBeVisible();
      await get.answer(page);
      await expect(page.getByTestId('user-menu')).toHaveAttribute('aria-label', /시험약사/);
      await expect(expiredDialog(page)).toHaveCount(0);
    });
  }
});

test.describe('로그인하는 답이 늦게 올 때', () => {
  async function signingIn(page: Page, make: (server: FakeServer) => { status?: number; json: unknown }) {
    const server = await fakeServer(page);
    await page.goto('/password-reset');
    await page.getByRole('link', { name: /로그인/ }).first().click();
    const post = holdNext(server, POST_SESSION, () => make(server));
    await fillLogin(page);
    await post.arrived;
    return post;
  }
  const succeed = (server: FakeServer) => { server.signedIn = true; server.selected = ph1.id; return sessionOf('first', ph1, [ph1]); };

  test('비밀번호 재설정으로 옮기지 않고 이유를 알린다', async ({ page }) => {
    const post = await signingIn(page, succeed);
    const link = page.getByRole('link', { name: '비밀번호를 잊으셨나요?' });
    await expect(link).toHaveAttribute('aria-disabled', 'true');
    await press(link);
    await expect(page.getByTestId('login-busy')).toContainText('로그인을 확인하는 중');
    await expect(page).toHaveURL(/\/login$/);
    await post.answer(page);
    await expect(topPharmacy(page)).toHaveText(ph1.name);
  });

  test('로그인하지 못했으면 비밀번호 재설정으로 갈 수 있다', async ({ page }) => {
    const post = await signingIn(page, () => ({ status: 401, json: { detail: 'invalid_credentials' } }));
    const link = page.getByRole('link', { name: '비밀번호를 잊으셨나요?' });
    await press(link);
    await expect(page.getByTestId('login-busy')).toBeVisible();
    await post.answer(page);
    await expect(page.getByTestId('login-error')).toBeVisible();
    await expect(page.getByTestId('login-busy')).toHaveCount(0);
    await link.click();
    await expect(page).toHaveURL(/\/password-reset$/);
  });

  /** 답을 기다리다 뒤로 나간 뒤, 돌아와서 다음 사람이 로그인을 누른다. */
  async function nextPersonSignsIn(page: Page) {
    const server = await fakeServer(page);
    await page.goto('/password-reset');
    const toLogin = page.getByRole('link', { name: /로그인/ }).first();
    await toLogin.click();
    const post = holdNext(server, POST_SESSION, () => succeed(server));
    await fillLogin(page);
    await post.arrived;
    await page.goBack();
    await toLogin.click();
    await fillLogin(page, 'second@example.com');
    // 로그인은 쿠키 하나를 함께 쓴다. 앞사람의 답이 나중에 오면 쿠키도 앞사람의 것이 되므로, 두 로그인을 겹쳐 보내지 않는다.
    const posts = () => server.calls.filter(call => call.method === 'POST').map(call => call.path.replace('/api/v1/auth/', ''));
    await page.waitForTimeout(300);
    expect(posts()).toEqual(['session']);
    return { server, post, posts };
  }

  test('나간 사이 다음 사람이 로그인했으면, 앞사람의 로그인을 끝내고 다음 사람으로 연다', async ({ page }) => {
    const { server, post, posts } = await nextPersonSignsIn(page);
    await post.answer(page);
    await expect(page.getByTestId('user-menu')).toHaveAttribute('aria-label', /둘째약사/);
    await expect(expiredDialog(page)).toHaveCount(0);
    expect(posts()).toEqual(['session', 'logout', 'session']);
    expect(server.email).toBe('second@example.com');
  });

  test('나간 사이 다음 사람이 로그인하지 못했어도, 앞사람의 로그인이 남지 않는다', async ({ page }) => {
    const { server, post } = await nextPersonSignsIn(page);
    server.override[POST_SESSION] = route => fail(route, 401, 'invalid_credentials');
    await post.answer(page);
    await expect(page.getByTestId('login-error')).toBeVisible();
    expect(server.signedIn).toBe(false);
    await page.reload();
    await expect(page.getByLabel('이메일')).toBeVisible();
  });

  test('뒤로 가기로 나갔으면 보던 화면에 두고, 로그인은 남아 있다', async ({ page }) => {
    const post = await signingIn(page, succeed);
    await page.goBack();
    await expect(page).toHaveURL(/\/password-reset$/);
    await post.answer(page);
    await expect(page).toHaveURL(/\/password-reset$/);
    await page.getByRole('link', { name: /로그인/ }).first().click();
    await expect(topPharmacy(page)).toHaveText(ph1.name);
  });
});

test.describe('뒤로 가기로 로그인 화면에 나왔을 때', () => {
  async function leave(page: Page) {
    await page.clock.install();
    const server = await fakeServer(page.context());
    await signIn(page);
    await expect(page.getByTestId('topbar-unconfirmed')).toHaveText('미확인 0건');
    await page.goBack();
    await expect(stillSignedIn(page)).toContainText('시험약사님이');
    return server;
  }

  test('시간이 지나면 서버에서도 로그아웃한다', async ({ page }) => {
    const server = await leave(page);
    await page.clock.fastForward(20_000);
    expect(server.signedIn).toBe(true);
    await page.clock.fastForward(11_000);
    await expect(page.getByTestId('login-reason')).toHaveText('로그아웃했습니다.');
    await expect.poll(() => server.signedIn).toBe(false);
  });

  test('다음 사람이 로그인하면 앞사람의 로그인을 먼저 끝낸다', async ({ page }) => {
    const server = await leave(page);
    await fillLogin(page, 'second@example.com');
    await expect(page.getByTestId('user-menu')).toHaveAttribute('aria-label', /둘째약사/);
    expect(server.calls.filter(call => call.method === 'POST').map(call => call.path.replace('/api/v1/auth/', ''))).toEqual(['session', 'logout', 'session']);
  });

  test('돌아오면 그사이 생긴 이상을 알리고, 한참 보기만 하다가 새로고침해도 로그인이 남아 있다', async ({ page }) => {
    const server = await leave(page);
    feedOf(server).pouch('anomaly');
    await page.getByRole('button', { name: '계속 사용' }).click();
    await expect(topPharmacy(page)).toHaveText(ph1.name);
    await expect(popup(page)).toContainText('#0001');
    await page.clock.fastForward(40_000);
    await page.reload();
    await expect(topPharmacy(page)).toHaveText(ph1.name);
    expect(server.signedIn).toBe(true);
  });

  for (const [name, seconds, stays] of [
    ['시간을 세다가 탭을 닫았으면, 나중에 열 때 그 로그인을 이어 쓰지 않는다', 40, false],
    ['시간을 세다가 탭을 닫았어도, 바로 다시 열면 그대로 쓴다', 10, true],
  ] as const) {
    test(name, async ({ page }) => {
      const server = await leave(page);
      const next = await page.context().newPage();
      await page.close();
      await next.clock.fastForward(seconds * 1_000);
      await next.goto('/live');
      if (stays) await expect(topPharmacy(next)).toHaveText(ph1.name);
      else await expect(next.getByLabel('이메일')).toBeVisible();
      expect(server.signedIn).toBe(stays);
    });
  }
});

const pendingScreens: [string, string, 'not-connected' | 'preparing'][] = [
  ['/devices', '장비 상태', 'not-connected'],
  ['/devices/device-1', '장비 상태', 'not-connected'],
  ['/stats', '통계', 'preparing'],
  ['/accounts', '계정 관리', 'preparing'],
  ['/settings/subscription', '구독 및 라이선스', 'preparing'],
  ['/admin', '운영자 콘솔', 'preparing'],
];
test('연결하지 않은 화면은 가상 값 대신 안내를 보여 주고, 만료 창을 띄우지 않는다', async ({ page }) => {
  await fakeServer(page);
  await signIn(page);
  await expect(page.getByTestId('topbar-pharmacy')).toBeVisible();
  for (const [path, title, reason] of pendingScreens) {
    await page.goto(path);
    await pendingTitle(page, title);
    await expect(page.getByTestId(`pending-${reason}`)).toBeVisible();
    await expect(page.getByText('서버 연결 중 ·')).toBeVisible();
    // 상단바의 실시간 값은 어느 화면에서나 서버 값이다.
    await expect(page.getByTestId('topbar-unconfirmed')).toHaveText('미확인 0건');
    await expect(page.getByTestId('session-expired')).toHaveCount(0);
    await expect(page.locator('body')).not.toContainText(/시연|1호기|DEMO-/);
  }
  await page.goto('/settings/notifications');
  await expect(page.getByText('준비 중입니다. 서버에 이 기능이 생기면 보여 드립니다.')).toBeVisible();
  await expect(page.locator('body')).not.toContainText(/시연|1호기/);
});

test('비밀번호 재설정과 초대 수락은 준비 중으로 안내하고 가상 계정을 보여 주지 않는다', async ({ page }) => {
  await fakeServer(page);
  await page.goto('/login');
  await expect(page.getByTestId('login-signup-note')).toContainText('준비 중');
  await expect(page.locator('body')).not.toContainText('medilux.test');
  await page.getByRole('link', { name: '비밀번호를 잊으셨나요?' }).click();
  await expect(page.getByTestId('pending-preparing')).toBeVisible();
  await page.goto('/invite?token=x');
  await expect(page.getByTestId('pending-preparing')).toBeVisible();
});

for (const [width, height] of [[1440, 900], [768, 1024], [390, 844]]) {
  test(`${width}px: 가로로 넘치지 않고 접근성 위반이 없다`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const server = await fakeServer(page, { pharmacies: [ph1, ph2] });
    const check = async () => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();
      expect(violations.map(item => `${item.id}: ${item.nodes[0].html.slice(0, 120)}`)).toEqual([]);
    };
    server.override['POST /api/v1/auth/session'] = route => fail(route, 403, 'untrusted_origin');
    await signIn(page);
    await expect(page.getByTestId('login-error')).toBeVisible();
    await check();
    server.override = {};
    await signIn(page);
    await pendingTitle(page, '약국 선택');
    await check();
    await page.goBack();
    await expect(stillSignedIn(page)).toBeVisible();
    await check();
    const heights = await stillSignedIn(page).getByRole('button').evaluateAll(buttons => buttons.map(button => button.getBoundingClientRect().height));
    expect(heights).toEqual([44, 44]);
    await page.getByRole('button', { name: '계속 사용' }).click();
    await page.getByRole('button', { name: '시험약국' }).click();
    await pendingTitle(page, '실시간 검수');
    await check();
    await page.goto('/settings/notifications');
    await pendingTitle(page, '알림 및 개인정보');
    await check();
    server.override['POST /api/v1/auth/logout'] = route => route.abort();
    await openUserMenu(page);
    await page.getByRole('menuitem', { name: '로그아웃' }).click();
    await expect(page.getByTestId('logout-failed')).toBeVisible();
    await check();
  });
}
