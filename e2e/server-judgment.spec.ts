import type { Page, Route } from '@playwright/test';
import { chooseDecision, expect, openUserMenu, pagination, pick, query, resultHeading, resultRows, rightAfterNavigation, selectBox, test, waitLoaded } from './fixtures';
import { expectNoLayoutOrAxeProblem, expectUnconfirmed, fail, fakeServer, feedOf, open, PASSWORD, ph1, ph2, poll, popup, problem, readFailed, sounds, type FakeInspection, type FakeServer } from './serverFixtures';

// 서버 모드의 약포지 판정(S-04)과 검수 이력(S-05). 백엔드 응답은 serverFixtures.ts가 흉내 낸다.

test.use({ signedIn: false, allowedConsole: ['Failed to load resource'] });

const DEVICE = '조제실 장비';
const title = (page: Page) => page.getByRole('heading', { level: 1 });
const saveButton = (page: Page) => page.getByRole('button', { name: /(판정 저장|판정 변경 저장|저장 중…)$/ });
const saveError = (page: Page) => page.locator('.save-error');
const status = (page: Page) => page.getByTestId('judgment-status');
const dialog = (page: Page) => page.getByRole('dialog');
const memo = (page: Page) => page.getByLabel('메모');
const topbarCount = (page: Page, count: number) => expect(page.getByTestId('topbar-unconfirmed')).toHaveText(`미확인 ${count}건`);
const judgmentName = (item: FakeInspection) => `inspections/${item.id}/judgment`;
const saves = (server: FakeServer) => server.calls.filter(call => call.method === 'POST' && call.path.endsWith('/judgment')).map(call => call.body as Record<string, unknown>);
const historyCalls = (server: FakeServer) => server.calls.filter(call => call.path.endsWith('/inspections')).map(call => call.search);

/** 미확인 이상 count건을 두고 첫 번째 건의 판정 화면까지 간다. */
async function openPouch(page: Page, { count = 2, pharmacies = [ph1] } = {}) {
  let item!: FakeInspection;
  const server = await open(page, ({ feeds }) => {
    item = feeds[ph1.id].pouch('anomaly', { quiet: true });
    for (let i = 1; i < count; i++) feeds[ph1.id].pouch('anomaly', { quiet: true });
  }, pharmacies);
  await page.getByRole('link', { name: `${DEVICE} #0001 약포지 확인` }).click();
  await expect(title(page)).toHaveText(`${DEVICE} · #0001 약포지 판정`);
  await expect(saveButton(page)).toBeVisible();
  return { server, item };
}

async function fillFalsePositive(page: Page, text = '그림자') {
  await chooseDecision(page, 'AI 오검출');
  await memo(page).fill(text);
}

/** 놓아줄 때까지 답하지 않는 응답. */
function held(answer: (route: Route) => Promise<void>) {
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  return { release, handler: async (route: Route) => { await gate; await answer(route).catch(() => {}); } };
}

// ── 판정 저장 ──

test('판정을 저장하면 들어온 화면으로 돌아가고, 건수·목록이 바로 맞고, 방금 판정한 건을 다시 알리지 않는다', async ({ page }) => {
  const { server, item } = await openPouch(page);
  await chooseDecision(page, '실제 오류');
  await pick(page, 'error-type', '정제 부족');
  await page.getByLabel(/조치 완료/).check();
  await memo(page).fill('  1정 부족  ');
  await saveButton(page).click();
  await expect(page).toHaveURL(/\/live$/);
  await expect(page.locator('.flash-notice')).toContainText(`${DEVICE} #0001 판정이 저장됐습니다`);
  await expect(page.locator('.flash-notice')).toContainText('미확인 1건 남음');
  await expectUnconfirmed(page, 1);
  await expect(page.getByRole('link', { name: `${DEVICE} #0001 약포지 확인` })).toHaveCount(0);
  const [sent, ...others] = saves(server);
  expect(others).toEqual([]);
  expect(sent).toEqual({ decision: 'error', errorType: 'missing', memo: '1정 부족', actionDone: true, version: 0, idempotencyKey: expect.stringMatching(/^[0-9a-f-]{36}$/) });
  expect(item.version).toBe(1);
  await poll(page, server, 2);
  await expectUnconfirmed(page, 1);
  await expect(popup(page)).toHaveCount(0);
  expect(await sounds(page)).toBe(0);
});

test('AI 오검출이면 오류 유형과 조치 완료를 보내지 않고, 저장 중에 또 눌러도 한 번만 보낸다', async ({ page }) => {
  const { server, item } = await openPouch(page);
  const wait = held(route => route.fulfill(feedOf(server).save(item.id, route.request().postDataJSON())));
  server.feedOverride[judgmentName(item)] = wait.handler;
  await chooseDecision(page, '실제 오류');
  await pick(page, 'error-type', '정제 부족');
  await fillFalsePositive(page);
  await saveButton(page).click();
  await expect(saveButton(page)).toHaveText('저장 중…');
  await saveButton(page).click({ force: true });
  await memo(page).press('Control+Enter');
  wait.release();
  await expect(page).toHaveURL(/\/live$/);
  expect(saves(server)).toHaveLength(1);
  expect(Object.keys(saves(server)[0]).sort()).toEqual(['decision', 'idempotencyKey', 'memo', 'version']);
});

test('저장 직전에 만든 스냅샷이 저장 뒤에 와도 판정한 건이 미확인으로 되돌아가거나 알리지 않는다', async ({ page }) => {
  const { server } = await openPouch(page);
  const old = feedOf(server).snapshot(20);
  const stale = JSON.parse(JSON.stringify(old)) as typeof old;
  const wait = held(route => route.fulfill({ json: stale }));
  // 이벤트가 409면 스냅샷부터 다시 받는다.
  server.feedOverride.events = route => fail(route, 409, 'inspection_feed_cursor_ahead');
  server.feedOverride.snapshot = wait.handler;
  await poll(page, server, 1);
  await fillFalsePositive(page);
  await saveButton(page).click();
  await expect(page).toHaveURL(/\/live$/);
  server.feedOverride = {};
  wait.release();
  await poll(page, server, 2);
  await expectUnconfirmed(page, 1);
  await expect(popup(page)).toHaveCount(0);
  expect(await sounds(page)).toBe(0);
});

test('다른 약사가 먼저 저장했으면 409의 판정을 보여 주고, 유지와 변경을 고르게 한다', async ({ page }) => {
  const { server, item } = await openPouch(page);
  server.feedOverride.events = readFailed; // 실시간으로 아직 전해지지 않은 상태
  await fillFalsePositive(page);
  feedOf(server).judge(item);
  await saveButton(page).click();
  await expect(dialog(page)).toContainText('다른 약사가 먼저 판정했습니다');
  await expect(dialog(page)).toContainText('다른약사님이');
  await page.getByRole('button', { name: '저장된 판정 유지' }).click();
  await expect(status(page)).toContainText('다른약사의 판정을 유지했습니다');
  await expect(saveButton(page)).toHaveCount(0);
  expect(item.version).toBe(1);

  // 이어서 재판정: 다른 약사의 판정이라 확인하고, 그 사이 또 바뀌면 다시 409다.
  await page.getByRole('button', { name: /판정 변경|재판정/ }).click();
  await dialog(page).getByRole('button', { name: '판정 변경' }).click();
  await fillFalsePositive(page);
  feedOf(server).judge(item, { errorType: 'extra', judgedBy: '셋째약사' });
  await saveButton(page).click();
  await expect(dialog(page)).toContainText('셋째약사님이');
  await page.getByRole('button', { name: '내 판정으로 변경' }).click();
  await expect(page).toHaveURL(/\/live$/);
  await expect(page.locator('.flash-notice')).toContainText('판정을 변경했습니다');
  expect(saves(server).map(body => body.version)).toEqual([0, 1, 2]);
  expect(new Set(saves(server).map(body => body.idempotencyKey)).size).toBe(3);
  expect(item.judgmentHistory).toHaveLength(2);
});

test('입력하는 중에 다른 약사의 판정이 실시간으로 오면 입력을 남긴 채 알린다', async ({ page }) => {
  const { server, item } = await openPouch(page);
  await fillFalsePositive(page);
  feedOf(server).judge(item);
  await poll(page, server);
  await expect(status(page)).toContainText('다른약사님이');
  await expect(status(page)).toContainText('입력한 내용은 그대로 있습니다');
  await expect(memo(page)).toHaveValue('그림자');
  await topbarCount(page, 1);
});

const rejections: [string, (route: Route) => Promise<void>, string, string][] = [
  ['403 권한 없음', route => fail(route, 403, 'forbidden'), '판정을 저장하지 못했습니다', '권한이 없습니다'],
  ['403 허용되지 않은 주소', route => fail(route, 403, 'untrusted_origin'), '판정을 저장하지 못했습니다', '허용되지 않은 웹 주소'],
  ['404 없는 약포지', route => fail(route, 404, 'pouch_not_found'), '판정을 저장하지 못했습니다', '검수 건을 찾을 수 없어'],
  ['422 판정 대상 아님', route => fail(route, 422, 'pouch_not_reviewable'), '판정을 저장하지 못했습니다', '지금은 판정할 수 없는 약포지'],
  ['422 입력값', route => fail(route, 422, [{ loc: ['body', 'memo'], msg: 'too long' }]), '판정을 저장하지 못했습니다', '입력값을 확인'],
  ['500 서버 오류', route => fail(route, 500, 'internal'), '판정을 저장하지 못했습니다', '서버 오류로'],
  ['무응답', route => route.abort(), '저장됐는지 확인하지 못했습니다', '서버의 답을 받지 못했습니다'],
  ['504', route => fail(route, 504, 'timeout'), '저장됐는지 확인하지 못했습니다', '서버의 답을 읽을 수 없습니다'],
  ['서버가 아닌 곳의 HTML 답', route => route.fulfill({ contentType: 'text/html', body: '<h1>ok</h1>' }), '저장됐는지 확인하지 못했습니다', '서버의 답을 읽을 수 없습니다'],
];
test('저장이 실패하면 이유를 구분해 알리고, 입력과 미확인 건수를 그대로 둔다', async ({ page }) => {
  const { server, item } = await openPouch(page);
  await fillFalsePositive(page);
  for (const [name, answer, heading, reason] of rejections) {
    await test.step(name, async () => {
      server.feedOverride[judgmentName(item)] = answer;
      await saveButton(page).click();
      await expect(saveError(page)).toContainText(heading);
      await expect(saveError(page)).toContainText(reason);
      await expect(page.locator('.save-error-region')).toBeFocused();
      await expect(memo(page)).toHaveValue('그림자');
      await topbarCount(page, 2);
    });
  }
  // 같은 내용이므로 중복 방지 번호는 하나다. 원인이 풀리면 그대로 저장된다.
  expect(new Set(saves(server).map(body => body.idempotencyKey)).size).toBe(1);
  server.feedOverride = {};
  await saveButton(page).click();
  await expect(page).toHaveURL(/\/live$/);
  await expectUnconfirmed(page, 1);
});

test('로그인이 만료되면 만료 창을 띄우고, 다시 로그인할 때까지 입력을 지우지 않는다', async ({ page }) => {
  const { server, item } = await openPouch(page);
  await fillFalsePositive(page);
  server.signedIn = false;
  await saveButton(page).click();
  await expect(page.getByTestId('session-expired')).toBeVisible();
  await expect(memo(page)).toHaveValue('그림자');
  expect(item.version).toBe(0);
});

test('답만 받지 못한 저장은 같은 번호로 다시 보내 한 번만 기록된다', async ({ page }) => {
  const { server, item } = await openPouch(page);
  server.feedOverride.events = readFailed;
  server.feedOverride[judgmentName(item)] = async route => { feedOf(server).save(item.id, route.request().postDataJSON()); await route.abort(); };
  await fillFalsePositive(page);
  await saveButton(page).click();
  await expect(saveError(page)).toContainText('같은 내용으로 다시 저장하면 한 번만 기록됩니다');
  expect(item.version).toBe(1);
  // 저장됐을 수 있는데 미확인으로 남는다고 단정하지 않는다.
  await page.getByRole('link', { name: '← 실시간 검수로' }).click();
  await expect(dialog(page)).toContainText('저장됐는지 확인하지 못했습니다');
  await page.getByRole('button', { name: '계속 입력' }).click();
  server.feedOverride[judgmentName(item)] = route => fail(route, 500, 'internal');
  await saveButton(page).click();
  await expect(saveError(page)).toContainText('앞서 보낸 판정은 서버에 저장됐을 수 있습니다');
  delete server.feedOverride[judgmentName(item)];
  await saveButton(page).click();
  await expect(page).toHaveURL(/\/live$/);
  expect(new Set(saves(server).map(body => body.idempotencyKey)).size).toBe(1);
  expect(item.version).toBe(1);
  expect(item.judgmentHistory).toEqual([]);
});

test('답을 받지 못한 저장이 실시간 검수로 확인되면 저장된 판정을 보여 준다', async ({ page }) => {
  const { server, item } = await openPouch(page);
  server.feedOverride.events = readFailed;
  server.feedOverride[judgmentName(item)] = async route => { feedOf(server).save(item.id, route.request().postDataJSON()); await route.abort(); };
  await fillFalsePositive(page);
  await saveButton(page).click();
  await expect(saveError(page)).toBeVisible();
  server.feedOverride = {};
  await poll(page, server);
  await expect(status(page)).toContainText('보낸 판정이 서버에 저장된 것을 확인했습니다');
  await expect(saveButton(page)).toHaveCount(0);
  await topbarCount(page, 1);
  // 버릴 입력이 없으므로 묻지 않고 나간다.
  await page.getByRole('link', { name: '← 실시간 검수로' }).click();
  await expectUnconfirmed(page, 1);
});

test('내 판정은 바로 고칠 수 있고, 앞의 판정이 기록에 남는다', async ({ page }) => {
  let item!: FakeInspection;
  const server = await open(page, ({ feeds }) => {
    item = feeds[ph1.id].pouch('anomaly', { quiet: true });
    feeds[ph1.id].judge(item, { judgedBy: '시험약사' });
  });
  await page.goto(`/inspections/${item.id}`);
  await expect(title(page)).toContainText('#0001');
  // 처음 불러온 판정을 방금 들어온 판정처럼 알리지 않는다.
  await expect(status(page)).toHaveText('');
  await page.getByRole('button', { name: /판정 변경|재판정/ }).click();
  await fillFalsePositive(page, '다시 보니 그림자');
  await saveButton(page).click();
  await expect(page).toHaveURL(/\/live$/);
  expect(saves(server)[0]).toMatchObject({ decision: 'false-positive', version: 1 });
  await page.goBack();
  await expect(page.locator('main')).toContainText('다시 보니 그림자');
  expect(item.judgmentHistory).toHaveLength(1);
});

// 주소만 먼저 바뀌고 화면이 늦게 따라오면, 그 틈에 누른 것이 이전 화면 기준으로 처리된다. 느린 컴퓨터일수록 틈이 길다.
// 아래와 이력의 같은 검사는 틈이 생기는 순간에 페이지 안에서 누르므로, 검사하는 컴퓨터의 속도와 상관없다.
test('저장을 마치고 화면이 바뀌는 순간에 뒤로 가기를 눌러도 무시되지 않는다', async ({ page }) => {
  await openPouch(page);
  await fillFalsePositive(page, '바로 뒤로');
  await page.evaluate(() => {
    const push = history.pushState;
    history.pushState = function (...args) {
      push.apply(this, args);
      if (location.pathname === '/live') history.back();
    };
  });
  await saveButton(page).click();
  // 판정이 저장된 약포지에만 있는 버튼이다.
  await expect(page.getByRole('button', { name: /판정 변경|재판정/ })).toBeVisible();
  await expect(page.locator('main')).toContainText('바로 뒤로');
  await expect(dialog(page)).toHaveCount(0);
});

test('저장을 마친 바로 다음 순간에 알림의 약포지를 열어도, 돌아갈 곳은 방금 저장한 약포지가 아니라 실시간 검수다', async ({ page }) => {
  const { server } = await openPouch(page);
  feedOf(server).pouch('anomaly');
  await poll(page, server);
  await expect(popup(page)).toBeVisible();
  await fillFalsePositive(page);
  const acted = await rightAfterNavigation(page, '/live', () => document.querySelector<HTMLElement>('.alert-popup-actions button')!.click());
  await saveButton(page).click();
  await acted();
  await expect(title(page)).toContainText('#0003');
  await page.locator('.back-link').first().click();
  await expect(page).toHaveURL(/\/live$/);
});

test('저장하는 중에 다른 화면으로 가면, 끝난 뒤 옮기지 않고 결과만 알린다', async ({ page }) => {
  const { server, item } = await openPouch(page);
  const wait = held(route => route.fulfill(feedOf(server).save(item.id, route.request().postDataJSON())));
  server.feedOverride[judgmentName(item)] = wait.handler;
  await fillFalsePositive(page);
  await saveButton(page).click();
  await page.getByRole('link', { name: '검수 이력', exact: true }).click();
  await expect(dialog(page)).toContainText('판정을 저장하는 중입니다');
  await dialog(page).getByRole('button', { name: '이동' }).click();
  await waitLoaded(page);
  wait.release();
  await expect(page.locator('.flash-notice')).toContainText('#0001 판정이 저장됐습니다');
  await expect(page).toHaveURL(/\/history$/);
  await topbarCount(page, 1);
});

test.describe('이 탭에서 약국을 누르고 답이 오기 전에 뒤로 가면, 다른 탭에서 바꿨다고 알리지 않는다', () => {
  const PUT = 'PUT /api/v1/auth/session/pharmacy';
  const pharmacies = [ph1, ph2];

  /** 약국 변경에서 둘째약국을 누르고 뒤로 간다. 서버의 약국은 change를 부를 때 바뀐다. 바뀐 약국을 따라가면 문구가 사라지므로, 세션을 다시 묻는 답을 붙잡아 둔다. */
  async function leaveWhileChanging(page: Page, server: FakeServer, change: () => void = () => {}) {
    await openUserMenu(page);
    await page.getByRole('menuitem', { name: '약국 변경' }).click();
    const [pressed, follow] = [held(route => route.abort()), held(route => route.fallback())];
    server.override[PUT] = pressed.handler;
    server.override['GET /api/v1/auth/session'] = follow.handler;
    await page.getByRole('button', { name: ph2.name }).click();
    await expect.poll(() => server.calls.some(call => call.method === 'PUT' && call.path.endsWith('/session/pharmacy') && (call.body as { pharmacyId: string }).pharmacyId === ph2.id)).toBe(true);
    change();
    await page.goBack();
    return () => { server.override = {}; pressed.release(); follow.release(); };
  }

  test('판정 저장', async ({ page }) => {
    const { server, item } = await openPouch(page, { pharmacies });
    const finish = await leaveWhileChanging(page, server);
    await fillFalsePositive(page);
    server.selected = ph2.id;
    await saveButton(page).click();
    await expect(saveError(page)).toContainText('선택한 약국이 바뀌어 저장하지 못했습니다');
    await expect(page.locator('main')).not.toContainText('다른 탭');
    expect(item.version).toBe(0);
    finish();
  });

  test('판정 화면 불러오기', async ({ page }) => {
    const { server } = await openPouch(page, { pharmacies });
    const finish = await leaveWhileChanging(page, server, () => { server.selected = ph2.id; });
    await expect(page.getByTestId('judgment-load-error')).toContainText('선택한 약국이 바뀌었습니다');
    await expect(page.locator('main')).not.toContainText('다른 탭');
    finish();
  });

  test('검수 이력 조회', async ({ page }) => {
    const { server } = await openPouch(page, { pharmacies });
    await page.getByRole('link', { name: '검수 이력', exact: true }).click();
    await waitLoaded(page);
    const finish = await leaveWhileChanging(page, server, () => { server.selected = ph2.id; });
    await expect(page.locator('.history-error')).toContainText('선택한 약국이 바뀌었습니다');
    await expect(page.locator('main')).not.toContainText('다른 탭');
    finish();
  });
});

const savingDialog = (page: Page) => page.getByRole('dialog').filter({ has: page.getByTestId('exit-held') });

test('저장이 끝날 때까지 약국 변경과 로그아웃을 막고 이유를 알리며, 실패하면 그 자리에서 결과를 보여 준다', async ({ page }) => {
  const { server, item } = await openPouch(page, { pharmacies: [ph1, ph2] });
  const wait = held(route => fail(route, 500, 'internal'));
  server.feedOverride[judgmentName(item)] = wait.handler;
  await fillFalsePositive(page);
  await saveButton(page).click();
  for (const name of ['약국 변경', '로그아웃']) {
    await openUserMenu(page);
    await page.getByRole('menuitem', { name }).click();
    await expect(savingDialog(page)).toContainText('판정을 저장하는 중입니다');
    await expect(page).toHaveURL(/\/inspections\//);
    if (name === '약국 변경') await page.getByRole('button', { name: '확인', exact: true }).click();
    if (name === '약국 변경') await expect(savingDialog(page)).toHaveCount(0);
  }
  // 끝나면 창이 스스로 닫히고, 가려져 있던 실패 안내로 간다.
  wait.release();
  await expect(savingDialog(page)).toHaveCount(0);
  await expect(saveError(page)).toContainText('판정을 저장하지 못했습니다');
  await expect(page.locator('.save-error-region')).toBeFocused();
  expect(server.signedIn).toBe(true);
  // 저장이 끝났으므로 이제는 나갈 수 있다. 저장하지 않은 입력은 평소처럼 묻는다.
  await openUserMenu(page);
  await page.getByRole('menuitem', { name: '약국 변경' }).click();
  await dialog(page).getByRole('button', { name: '저장하지 않고 이동' }).click();
  await expect(page).toHaveURL(/\/select-pharmacy$/);
});

test('저장하는 중에 다른 화면으로 옮긴 뒤에도, 결과를 알릴 때까지 약국 변경과 로그아웃을 막는다', async ({ page }) => {
  const { server, item } = await openPouch(page, { pharmacies: [ph1, ph2] });
  const wait = held(route => fail(route, 500, 'internal'));
  server.feedOverride[judgmentName(item)] = wait.handler;
  await fillFalsePositive(page);
  await saveButton(page).click();
  await page.getByRole('link', { name: '검수 이력', exact: true }).click();
  await dialog(page).getByRole('button', { name: '이동' }).click();
  await expect(page).toHaveURL(/\/history$/);
  await openUserMenu(page);
  await page.getByRole('menuitem', { name: '약국 변경' }).click();
  await expect(savingDialog(page)).toBeVisible();
  await expect(page).toHaveURL(/\/history$/);
  wait.release();
  await expect(page.locator('.flash-notice')).toContainText('#0001 판정을 저장하지 못했습니다');
  await expect(savingDialog(page)).toHaveCount(0);
  await openUserMenu(page);
  await page.getByRole('menuitem', { name: '로그아웃' }).click();
  await expect(page).toHaveURL(/\/login/);
});

test('이동할지 묻는 동안 저장이 실패하면, 묻던 창을 닫고 실패를 보여 준다', async ({ page }) => {
  const { server, item } = await openPouch(page);
  const wait = held(route => fail(route, 500, 'internal'));
  server.feedOverride[judgmentName(item)] = wait.handler;
  await fillFalsePositive(page);
  await saveButton(page).click();
  await page.getByRole('link', { name: '검수 이력', exact: true }).click();
  await expect(dialog(page)).toContainText('판정을 저장하는 중입니다');
  wait.release();
  await expect(dialog(page)).toHaveCount(0);
  await expect(saveError(page)).toContainText('판정을 저장하지 못했습니다');
  await expect(page.locator('.save-error-region')).toBeFocused();
  // 다시 이동하면 저장하지 않은 입력이 있다고 묻는다.
  await page.getByRole('link', { name: '검수 이력', exact: true }).click();
  await expect(dialog(page)).toContainText('저장하지 않은 판정이 있습니다');
});

test('저장하는 중이어도 자동 로그아웃은 막지 않고, 경고 창의 "지금 로그아웃"만 막는다', async ({ page }) => {
  const { server, item } = await openPouch(page);
  const wait = held(route => route.fulfill(feedOf(server).save(item.id, route.request().postDataJSON())));
  await fillFalsePositive(page);
  await page.clock.fastForward(14 * 60_000 + 10_000);
  await expect(page.getByTestId('idle-warning')).toBeVisible();
  // 경고 창이 뜬 채로 저장을 시작한다(창 뒤의 단축키 대신 화면의 버튼을 직접 누른다).
  server.feedOverride[judgmentName(item)] = wait.handler;
  await saveButton(page).evaluate((button: HTMLElement) => button.click());
  await expect(saveButton(page)).toHaveText('저장 중…');
  await page.getByRole('button', { name: '지금 로그아웃' }).click();
  await expect(savingDialog(page)).toBeVisible();
  await expect(page).toHaveURL(/\/inspections\//);
  // 저장 요청의 제한 시간(30초)보다 먼저 끝나도록 한 번에 돌린다.
  await page.clock.fastForward(16 * 60_000);
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByTestId('login-reason')).toContainText('자동으로 로그아웃했습니다');
  wait.release();
});

test('저장하는 중에 브라우저의 앞으로 가기로 약국 선택 화면에 가는 것도 막는다', async ({ page }) => {
  const { server, item } = await openPouch(page, { pharmacies: [ph1, ph2] });
  await openUserMenu(page);
  await page.getByRole('menuitem', { name: '약국 변경' }).click();
  await expect(page).toHaveURL(/\/select-pharmacy$/);
  await page.goBack();
  await expect(saveButton(page)).toBeVisible();
  const wait = held(route => route.fulfill(feedOf(server).save(item.id, route.request().postDataJSON())));
  server.feedOverride[judgmentName(item)] = wait.handler;
  await fillFalsePositive(page);
  await saveButton(page).click();
  await page.evaluate(() => history.forward());
  await expect(savingDialog(page)).toBeVisible();
  await expect(page).toHaveURL(/\/inspections\//);
  wait.release();
  await expect(page).toHaveURL(/\/live$/);
  await expect(savingDialog(page)).toHaveCount(0);
  await expect(page.locator('.flash-notice')).toContainText('#0001 판정이 저장됐습니다');
});

test('저장하는 중에 브라우저의 뒤로 가기로 로그인 화면에 가는 것도 막는다', async ({ page }) => {
  const server = await fakeServer(page);
  const item = feedOf(server).pouch('anomaly', { quiet: true });
  await page.goto(`/inspections/${item.id}`);
  await page.getByLabel('이메일').fill('tester@example.com');
  await page.getByLabel('비밀번호', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: '로그인', exact: true }).click();
  await expect(saveButton(page)).toBeVisible();
  const wait = held(route => route.fulfill(feedOf(server).save(item.id, route.request().postDataJSON())));
  server.feedOverride[judgmentName(item)] = wait.handler;
  await fillFalsePositive(page);
  await saveButton(page).click();
  await page.evaluate(() => history.back());
  await expect(savingDialog(page)).toBeVisible();
  await expect(page).toHaveURL(/\/inspections\//);
  wait.release();
  await expect(page).toHaveURL(/\/live$/);
  await expect(page.locator('.flash-notice')).toContainText('#0001 판정이 저장됐습니다');
});

test('저장 결과를 기다리며 다른 화면을 거쳐 로그인 화면에 나오면, "지금 로그아웃"도 저장이 끝날 때까지 막는다', async ({ page }) => {
  const { server, item } = await openPouch(page);
  const wait = held(route => route.fulfill(feedOf(server).save(item.id, route.request().postDataJSON())));
  server.feedOverride[judgmentName(item)] = wait.handler;
  await fillFalsePositive(page);
  await saveButton(page).click();
  await page.getByRole('link', { name: '검수 이력', exact: true }).click();
  await dialog(page).getByRole('button', { name: '이동' }).press('Enter');
  await expect(page).toHaveURL(/\/history$/);
  await page.goBack();
  await page.goBack();
  await page.goBack();
  await expect(page).toHaveURL(/\/login$/);
  await page.getByRole('button', { name: '지금 로그아웃' }).click();
  await expect(savingDialog(page)).toBeVisible();
  expect(server.signedIn).toBe(true);
  wait.release();
  await expect(savingDialog(page)).toHaveCount(0);
  expect(item.version).toBe(1);
  await page.getByRole('button', { name: '지금 로그아웃' }).click();
  await expect(page.getByTestId('login-reason')).toHaveText('로그아웃했습니다.');
});

// ── 약포지 불러오기 ──

test('없는 약포지와 불러오기 실패를 구분하고, 다시 시도할 수 있다', async ({ page }) => {
  const { server, item } = await openPouch(page);
  server.feedOverride[`inspections/${item.id}`] = route => fail(route, 500, 'internal');
  await page.reload();
  await expect(page.getByTestId('judgment-load-error')).toContainText('서버 오류로 불러오지 못했습니다');
  await expect(page.getByText('검수 건을 찾을 수 없습니다')).toHaveCount(0);
  server.feedOverride = {};
  await page.getByRole('button', { name: '다시 시도' }).click();
  await expect(title(page)).toContainText('#0001');
  await expect(title(page)).toBeFocused();
  await page.goto('/inspections/no-such-pouch');
  await expect(title(page)).toHaveText('검수 건을 찾을 수 없습니다');
});

test('직전·직후로 옮겨 가도 들어온 화면으로 돌아가고, 이웃을 못 받으면 없다고 하지 않는다', async ({ page }) => {
  let first!: FakeInspection;
  const server = await open(page, ({ feeds }) => {
    // 스냅샷 100건 밖이라 서버에 따로 물어야 하는 이웃
    first = feeds[ph1.id].pouch('match', { quiet: true });
    feeds[ph1.id].pouch('anomaly', { quiet: true });
    for (let i = 0; i < 105; i++) feeds[ph1.id].pouch('match', { quiet: true });
  });
  server.feedOverride[`inspections/${first.id}`] = readFailed;
  await page.getByRole('link', { name: `${DEVICE} #0002 약포지 확인` }).click();
  await expect(page.getByText('직전 약포지를 불러오지 못했습니다.')).toBeVisible();
  server.feedOverride = {};
  await page.getByRole('button', { name: '직전 약포지 다시 불러오기' }).click();
  await expect(page.getByRole('heading', { name: /직전 약포지/ })).toBeFocused();
  await page.getByRole('link', { name: '#0001 판정 화면 보기' }).click();
  await expect(title(page)).toContainText('#0001');
  await expect(page.getByText('직전 약포지가 없습니다.')).toBeVisible();
  await expect(saveButton(page)).toHaveCount(0); // 개수가 맞은 건은 판정하지 않는다
  await page.getByRole('link', { name: '← 실시간 검수로' }).click();
  await expectUnconfirmed(page, 1);
});

test('알림에서 판정으로 갔다가 돌아오면 알림과 미확인이 함께 사라진다', async ({ page }) => {
  const server = await open(page);
  feedOf(server).pouch('anomaly');
  await poll(page, server);
  await popup(page).getByRole('link').or(popup(page).getByRole('button', { name: /확인|판정/ })).first().click();
  await expect(title(page)).toContainText('#0001');
  await fillFalsePositive(page);
  await saveButton(page).click();
  await expect(page).toHaveURL(/\/live$/);
  await expectUnconfirmed(page, 0);
  await expect(popup(page)).toHaveCount(0);
});

test('마스킹이 정상이 아니면 이미지를 요청하지 않고, 상·하단 촬영본은 카메라마다 막는다', async ({ page }) => {
  const image = (item: string, view: string, maskingStatus = 'ok') => ({ view, detectedCount: view === 'top' ? 1 : 2, detections: [], maskingStatus, url: maskingStatus === 'ok' ? `/api/v1/pharmacies/${ph1.id}/inspections/${item}/images/${view}` : null });
  let item!: FakeInspection;
  const server = await open(page, ({ feeds }) => {
    item = feeds[ph1.id].pouch('unreadable', { quiet: true, unreadableReason: 'camera_count_mismatch' });
    item.images = [image(item.id, 'top'), image(item.id, 'bottom', 'failed')];
  });
  await page.goto(`/inspections/${item.id}`);
  const viewer = page.locator('.image-viewer');
  await expect(viewer.locator('img')).toHaveAttribute('src', /images\/top$/);
  await expect(page.getByTestId('count-mismatch')).toBeVisible();
  await page.getByText('하단 카메라 · 검출 2').click();
  await expect(viewer.locator('img')).toHaveCount(0);
  await expect(viewer.getByRole('button', { name: '확대' })).toBeDisabled();
  await page.getByText('상단 카메라 · 검출 1').click();
  await expect(viewer.locator('img')).toHaveCount(1);
  // 장비의 마스킹이 풀리면 열려 있던 이미지도 바로 막고, 새로 열어도 요청하지 않는다.
  feedOf(server).setMasking(0, 'failed');
  await poll(page, server);
  await expect(viewer.locator('img')).toHaveCount(0);
  await expect(page.getByText('이미지가 차단된 건입니다.')).toBeVisible();
  const before = server.calls.filter(call => call.path.includes('/images/')).length;
  await page.reload();
  await expect(title(page)).toContainText('#0001');
  await expect(page.getByText('이미지가 차단된 건입니다.')).toBeVisible();
  expect(server.calls.filter(call => call.path.includes('/images/'))).toHaveLength(before);
  expect(server.calls.filter(call => call.path.endsWith('/images/bottom'))).toEqual([]);
});

test('장비가 돌아오면, 막힌 동안 연 오래된 약포지의 이미지도 다시 열린다', async ({ page }) => {
  let old!: FakeInspection;
  const server = await open(page, ({ feeds }) => {
    const feed = feeds[ph1.id];
    // 스냅샷 100건 밖의 약포지. 서버는 장비 마스킹이 정상이 아니면 이미지 주소를 주지 않는다.
    old = feed.pouch('match', { quiet: true });
    for (let i = 0; i < 105; i++) feed.pouch('match', { quiet: true });
    feed.setMasking(0, 'failed');
  });
  const image = old.image;
  old.image = { url: null, maskingStatus: 'failed' };
  await page.goto(`/inspections/${old.id}`);
  await expect(title(page)).toContainText('#0001');
  await expect(page.locator('.image-viewer').getByTestId('masking-blocked')).toBeVisible();
  old.image = image;
  feedOf(server).setMasking(0, 'ok');
  await poll(page, server);
  await expect(page.locator('.image-viewer img')).toHaveCount(1);
});

/** 서버처럼, 장비 마스킹이 정상이 아니면 모든 약포지의 이미지 주소를 빼고 준다. */
function setServerMasking(server: FakeServer, status: 'ok' | 'failed') {
  const feed = feedOf(server);
  for (const item of feed.items) item.image = { url: status === 'ok' ? `/api/v1/pharmacies/${ph1.id}/inspections/${item.id}/images/top` : null, maskingStatus: status };
  feed.setMasking(0, status);
}

test('판정이 끝난 오래된 약포지도, 마스킹이 돌아오면 이미지가 다시 열린다', async ({ page }) => {
  let old!: FakeInspection;
  const server = await open(page, ({ feeds }) => {
    old = feeds[ph1.id].pouch('anomaly', { quiet: true });
    for (let i = 0; i < 105; i++) feeds[ph1.id].pouch('match', { quiet: true });
  });
  setServerMasking(server, 'failed');
  await poll(page, server);
  await page.getByRole('link', { name: `${DEVICE} #0001 약포지 확인` }).click();
  await expect(page.locator('.image-viewer').getByTestId('masking-blocked')).toBeVisible();
  // 다른 약사가 판정해 미확인에서 빠졌다. 복구된 순간에는 화면이 이 약포지를 가지고 있지만, 다시 받은 스냅샷에는 없다.
  feedOf(server).judge(old);
  setServerMasking(server, 'ok');
  await poll(page, server);
  await expect(page.locator('.image-viewer img')).toHaveCount(1);
});

test('마스킹이 풀렸다가 한 번의 확인 사이에 돌아와도 이미지가 다시 열린다', async ({ page }) => {
  let old!: FakeInspection;
  const server = await open(page, ({ feeds }) => {
    old = feeds[ph1.id].pouch('match', { quiet: true });
    for (let i = 0; i < 105; i++) feeds[ph1.id].pouch('match', { quiet: true });
  });
  await page.goto('/history');
  await waitLoaded(page);
  setServerMasking(server, 'failed');
  await page.evaluate(id => { history.pushState(null, '', `/inspections/${id}`); dispatchEvent(new PopStateEvent('popstate')); }, old.id);
  await expect(page.locator('.image-viewer').getByTestId('masking-blocked')).toBeVisible();
  setServerMasking(server, 'ok');
  await poll(page, server);
  await expect(page.locator('.image-viewer img')).toHaveCount(1);
});

test('이미지가 원래 막힌 약포지는 장비가 정상이어도 되풀이해서 묻지 않는다', async ({ page }) => {
  let old!: FakeInspection;
  const server = await open(page, ({ feeds }) => {
    old = feeds[ph1.id].pouch('match', { quiet: true, image: { url: null, maskingStatus: 'failed' } });
    for (let i = 0; i < 105; i++) feeds[ph1.id].pouch('match', { quiet: true });
  });
  await page.goto(`/inspections/${old.id}`);
  await expect(page.locator('.image-viewer').getByTestId('masking-blocked')).toBeVisible();
  await poll(page, server, 4);
  expect(server.calls.filter(call => call.path.endsWith(`/inspections/${old.id}`)).length).toBeLessThanOrEqual(3);
});

test('화면을 연 뒤 100건 넘게 촬영되고 스냅샷을 다시 받아도, 직후 약포지는 바로 다음 약포지다', async ({ page }) => {
  let last!: FakeInspection;
  const server = await open(page, ({ feeds }) => { last = feeds[ph1.id].pouch('anomaly', { quiet: true }); });
  const feed = feedOf(server);
  await page.getByRole('link', { name: `${DEVICE} #0001 약포지 확인` }).click();
  await expect(page.getByText('직후 약포지가 없습니다.')).toBeVisible();
  for (let i = 0; i < 130; i++) feed.pouch('match', { quiet: true });
  const next = page.getByRole('link', { name: '#0002 판정 화면 보기' });
  // 중간이 빠진 채로 다시 받는다. 서버에 묻지 못하면 엉뚱한 약포지 대신 받지 못했다고 알린다.
  server.feedOverride.events = route => fail(route, 409, 'inspection_feed_cursor_ahead');
  server.feedOverride[`inspections/${last.id}`] = readFailed;
  await poll(page, server);
  await expect(page.getByText('직후 약포지를 불러오지 못했습니다.')).toBeVisible();
  await expect(page.getByRole('link', { name: /#\d+ 판정 화면 보기/ })).toHaveCount(0);
  server.feedOverride = {};
  await page.getByRole('button', { name: '직후 약포지 다시 불러오기' }).click();
  await expect(next).toBeVisible();
  await poll(page, server, 2);
  await expect(next).toBeVisible();
  // 확인이 이어져도 같은 것을 되풀이해서 묻지 않는다.
  const asked = server.calls.filter(call => call.path.endsWith(`/inspections/${last.id}`)).length;
  await poll(page, server, 3);
  expect(server.calls.filter(call => call.path.endsWith(`/inspections/${last.id}`))).toHaveLength(asked);
});

test('판정 화면에서 사진을 받지 못해도, 입력을 잃지 않고 다시 시도할 수 있다', async ({ page }) => {
  let item!: FakeInspection;
  const server = await open(page, ({ feeds }) => { item = feeds[ph1.id].pouch('anomaly', { quiet: true }); });
  const viewer = page.locator('.image-viewer');
  server.feedOverride[`inspections/${item.id}/images/top`] = readFailed;
  await page.goto(`/inspections/${item.id}`);
  await expect(viewer.getByTestId('image-failed')).toBeVisible();
  await fillFalsePositive(page);
  server.feedOverride = {};
  await viewer.getByRole('button', { name: '사진 다시 시도' }).click();
  await expect(viewer.locator('img')).toBeFocused();
  await expect(memo(page)).toHaveValue('그림자');
  // 연결이 끊겼다 돌아오면 누르지 않아도 다시 받는다.
  server.feedOverride = { [`inspections/${item.id}/images/top`]: readFailed, events: readFailed };
  await page.reload();
  await expect(viewer.getByTestId('image-failed')).toBeVisible();
  await poll(page, server);
  await expect(problem(page)).toBeVisible();
  await fillFalsePositive(page);
  server.feedOverride = {};
  await poll(page, server, 2);
  await expect(viewer.locator('img')).toHaveCount(1);
  await expect(memo(page)).toHaveValue('그림자');
});

// ── 약국 변경·로그아웃 ──

test('저장하는 중에 다른 탭에서 약국이 바뀌면, 늦게 온 이전 약국의 답을 섞지 않는다', async ({ page }) => {
  const { server, item } = await openPouch(page, { pharmacies: [ph1, ph2] });
  const wait = held(route => route.fulfill(feedOf(server).save(item.id, route.request().postDataJSON())));
  server.feedOverride[judgmentName(item)] = wait.handler;
  await fillFalsePositive(page);
  await saveButton(page).click();
  await expect(saveButton(page)).toHaveText('저장 중…');
  server.selected = ph2.id;
  await poll(page, server);
  await expect(page.getByTestId('topbar-pharmacy')).toHaveText(ph2.name);
  wait.release();
  await expect(title(page)).toHaveText('검수 건을 찾을 수 없습니다');
  await poll(page, server);
  await topbarCount(page, 0);
  await expect(page.locator('body')).not.toContainText(/#0001|저장됐습니다|그림자/);
});

test('이력을 불러오는 중에 로그아웃하면, 늦은 답이 다음 로그인에 섞이지 않는다', async ({ page }) => {
  const server = await open(page, ({ feeds }) => { feeds[ph1.id].pouch('anomaly', { quiet: true }); });
  const wait = held(route => fail(route, 401, 'authentication_required'));
  server.feedOverride.inspections = wait.handler;
  await page.getByRole('link', { name: '검수 이력', exact: true }).click();
  await expect(page.locator('.history-loading')).toBeVisible();
  await openUserMenu(page);
  await page.getByText('로그아웃', { exact: true }).click();
  await expect(page).toHaveURL(/\/login/);
  await page.getByLabel('이메일').fill('tester@example.com');
  await page.getByLabel('비밀번호', { exact: true }).fill(PASSWORD);
  server.feedOverride = {};
  await page.getByRole('button', { name: '로그인', exact: true }).click();
  await expect(page.getByTestId('topbar-pharmacy')).toHaveText(ph1.name);
  wait.release();
  await poll(page, server);
  await expect(page.getByTestId('session-expired')).toHaveCount(0);
  await topbarCount(page, 1);
});

// ── 검수 이력 ──

/** 오늘 25건(이상 5·판독 불가 1 포함)과 어제 1건. 이상 하나는 판정이 끝났다. */
function fillHistory({ feeds }: FakeServer) {
  const feed = feeds[ph1.id];
  for (let i = 0; i < 19; i++) feed.pouch('match', { quiet: true });
  for (let i = 0; i < 5; i++) feed.pouch('anomaly', { quiet: true });
  feed.pouch('unreadable', { quiet: true });
  feed.judge(feed.items[19]);
  feed.pouch('match', { quiet: true, capturedAt: '2026-12-27T05:00:00Z' });
}
async function openHistory(page: Page) {
  const server = await open(page, fillHistory);
  await page.getByRole('link', { name: '검수 이력', exact: true }).click();
  await waitLoaded(page);
  return server;
}

test('이력을 조건·쪽으로 조회하고, 상세에서 돌아와도 새로고침해도 같은 조건과 결과다', async ({ page }) => {
  const server = await openHistory(page);
  await expect(resultHeading(page)).toContainText('25');
  await expect(page.locator('body')).not.toContainText(/시연|1호기|DEMO-|undefined|null/);
  await pagination(page).getByRole('button', { name: /다음/ }).click();
  await expect(page).toHaveURL(/page=2/);
  await waitLoaded(page);

  await pick(page, 'filter-period', '최근 7일');
  await pick(page, 'filter-device', DEVICE);
  await pick(page, 'filter-ai', '이상 가능성');
  await page.getByRole('button', { name: '조회', exact: true }).click();
  await expect(resultRows(page)).toHaveCount(5);
  expect(query(page)).toMatchObject({ period: '7d', device: `${ph1.id}-device-1` });
  expect(query(page)).not.toHaveProperty('page');
  const search = new URLSearchParams(historyCalls(server).at(-1));
  expect(Object.fromEntries(search)).toMatchObject({ period: '7d', deviceId: `${ph1.id}-device-1`, aiResult: 'suspected', page: '1' });

  const url = page.url();
  await page.getByRole('link', { name: '상세 보기' }).first().click();
  await expect(title(page)).toContainText('약포지 판정');
  await fillFalsePositive(page);
  await saveButton(page).click();
  await expect(page).toHaveURL(url);
  await waitLoaded(page);
  await expect(resultRows(page).first()).toContainText('AI 오검출');
  await page.reload();
  await waitLoaded(page);
  expect(page.url()).toBe(url);
  await expect(resultRows(page)).toHaveCount(5);
  await expect(selectBox(page, 'filter-device')).toContainText(DEVICE);
});

test('조회 결과가 바뀌는 순간에 상세 보기를 눌러도, 방금 조회한 조건으로 돌아온다', async ({ page }) => {
  await openHistory(page);
  await pick(page, 'filter-ai', '이상 가능성');
  await page.evaluate(() => {
    const rows = () => document.querySelectorAll('.ant-table-tbody tr.ant-table-row');
    new MutationObserver((_, observer) => {
      if (rows().length !== 5) return;
      observer.disconnect();
      rows()[0].querySelector<HTMLElement>('a.table-link')!.click();
    }).observe(document.body, { childList: true, subtree: true });
  });
  await page.getByRole('button', { name: '조회', exact: true }).click();
  await expect(title(page)).toContainText('약포지 판정');
  await page.getByRole('link', { name: '← 검수 이력으로' }).click();
  await expect(page).toHaveURL(/\/history\?ai=suspected$/);
  await expect(resultRows(page)).toHaveCount(5);
});

test('조회 결과가 다른 탭으로 옮긴 바로 다음 순간에 와도, 옮긴 화면에 그대로 있다', async ({ page }) => {
  await openHistory(page);
  await pick(page, 'filter-ai', '이상 가능성');
  await page.evaluate(() => {
    const original = window.fetch;
    window.fetch = async (...args) => {
      const response = await original(...args);
      if (/\/inspections\?/.test(String(args[0]))) await new Promise<void>(resolve => { (window as unknown as { releaseAnswer: () => void }).releaseAnswer = resolve; });
      return response;
    };
  });
  await page.getByRole('button', { name: '조회', exact: true }).click();
  await page.waitForFunction(() => 'releaseAnswer' in window);
  const acted = await rightAfterNavigation(page, '/live', () => (window as unknown as { releaseAnswer: () => void }).releaseAnswer());
  await page.getByRole('link', { name: '실시간 검수', exact: true }).click();
  await acted();
  await expect(page.getByTestId('summary-unconfirmed')).toBeVisible();
  await expect(page).toHaveURL(/\/live$/);
});

test('조회가 끝나 버튼이 풀리는 순간에 다시 조회해도 무시되지 않는다', async ({ page }) => {
  await openHistory(page);
  await pick(page, 'filter-ai', '이상 가능성');
  const calls = () => page.evaluate(() => (window as unknown as { calls: number }).calls);
  await page.evaluate(() => {
    const w = window as unknown as { calls: number };
    const original = window.fetch;
    w.calls = 0;
    // 두 번째 조회만 조금 뒤에 실패한다. 무시되지 않았으면 실패를 알린다.
    window.fetch = async (...args) => {
      if (!/\/inspections\?/.test(String(args[0])) || (w.calls += 1) === 1) return original(...args);
      await new Promise(resolve => { setTimeout(resolve, 300); });
      return new Response('{"detail":"internal"}', { status: 500, headers: { 'content-type': 'application/json' } });
    };
  });
  await page.evaluate(() => {
    const button = document.querySelector<HTMLElement>('.history-filters button[type=submit]')!;
    let busy = false;
    new MutationObserver((_, observer) => {
      if (button.textContent!.includes('중')) { busy = true; return; }
      if (!busy) return;
      observer.disconnect();
      button.click();
    }).observe(button, { childList: true, characterData: true, subtree: true, attributes: true });
  });
  await page.getByRole('button', { name: '조회', exact: true }).click();
  await expect.poll(calls).toBe(2);
  await expect(page.locator('.history-error')).toContainText('잠시 후 다시 시도하세요');
  await expect(resultRows(page)).toHaveCount(5);
});

for (const [name, answer] of [
  ['늦게 온 답', (route: Route) => route.fallback()],
  ['실패한 답', (route: Route) => fail(route, 500, 'internal')],
] as const) {
  test(`뒤로 갔다가 결과가 오기 전에 앞으로 가면, 보던 결과가 그대로 있다: ${name}`, async ({ page }) => {
    await openHistory(page);
    await pick(page, 'filter-ai', '이상 가능성');
    await page.getByRole('button', { name: '조회', exact: true }).click();
    await expect(page).toHaveURL(/ai=suspected/);
    await waitLoaded(page);
    const wait = held(answer);
    await page.route(/\/inspections\?/, wait.handler);
    const late = page.waitForResponse(/\/inspections\?/);
    await page.goBack();
    await expect(page.locator('.history-loading')).toBeVisible();
    if (name === '실패한 답') {
      wait.release();
      await expect(page.locator('.history-error')).toBeVisible();
    }
    await page.goForward();
    const settled = async () => {
      await waitLoaded(page);
      await expect(resultRows(page)).toHaveCount(5);
      await expect(page.locator('.history-error')).toHaveCount(0);
    };
    await settled();
    wait.release();
    await (await late).finished();
    await page.evaluate(() => new Promise(resolve => { setTimeout(resolve, 100); }));
    await settled();
  });
}

test('마지막 쪽을 넘는 주소는 마지막 쪽으로 맞추고, 모르는 장비 조건은 장비를 받은 뒤에 지운다', async ({ page }) => {
  await openHistory(page);
  await page.goto('/history?page=99');
  await waitLoaded(page);
  await expect.poll(() => Number(query(page).page)).toBeLessThan(99);
  expect(await resultRows(page).count()).toBeGreaterThan(0);
  await page.goto('/history?device=no-such-device');
  await waitLoaded(page);
  await expect.poll(() => query(page)).toEqual({});
  await expect(resultHeading(page)).toContainText('25');
});

test('결과가 없는 것과 조회 실패를 구분하고, 실패하면 이전 결과를 남긴다', async ({ page }) => {
  const server = await openHistory(page);
  await pick(page, 'filter-ai', '판독 불가');
  await pick(page, 'filter-period', '어제');
  await page.getByRole('button', { name: '조회', exact: true }).click();
  await expect(page.getByText('조건에 맞는 검수 이력이 없습니다.')).toBeVisible();
  await expect(page.locator('.history-error')).toHaveCount(0);
  await page.getByRole('region', { name: /조회 결과/ }).getByRole('button', { name: '조건 초기화' }).click();
  await expect(resultHeading(page)).toContainText('25');

  const reasons: [(route: Route) => Promise<void>, string][] = [
    [route => fail(route, 500, 'internal'), '잠시 후 다시 시도하세요'],
    [readFailed, '네트워크 연결을 확인'],
    [route => fail(route, 422, []), '서버가 조회 조건을 받아들이지 않았습니다'],
    [route => route.fulfill({ json: { items: [{ id: 1 }], total: 1 } }), '잠시 후 다시 시도하세요'],
  ];
  for (const [answer, text] of reasons) {
    server.feedOverride.inspections = answer;
    await page.getByRole('button', { name: '조회', exact: true }).click();
    await expect(page.locator('.history-error')).toContainText(text);
    await expect(page.getByText('조건에 맞는 검수 이력이 없습니다.')).toHaveCount(0);
    await expect(resultHeading(page)).toContainText('25');
  }
  server.feedOverride = {};
  await page.getByRole('button', { name: '다시 시도' }).click();
  await waitLoaded(page);
  await expect(page.locator('.history-error')).toHaveCount(0);
});

for (const [width, height] of [[1440, 900], [768, 1024], [390, 844]]) {
  test(`${width}px: 판정과 이력이 가로로 넘치지 않고 접근성 위반이 없다`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    let item!: FakeInspection;
    const server = await open(page, state => {
      fillHistory(state);
      item = state.feeds[ph1.id].items[20];
      item.images = ['top', 'bottom'].map(view => ({ view, detectedCount: 12, detections: [{ x: 0.2, y: 0.2, width: 0.1, height: 0.1 }], maskingStatus: 'ok', url: `/api/v1/pharmacies/${ph1.id}/inspections/${item.id}/images/${view}` }));
    });
    await page.goto(`/inspections/${item.id}`);
    await expect(saveButton(page)).toBeVisible();
    await expectNoLayoutOrAxeProblem(page);
    await fillFalsePositive(page);
    const wait = held(readFailed);
    server.feedOverride[judgmentName(item)] = wait.handler;
    await saveButton(page).click();
    await openUserMenu(page);
    await page.getByRole('menuitem', { name: '로그아웃' }).click();
    await expect(savingDialog(page).getByRole('button', { name: '확인', exact: true })).toBeFocused();
    await expectNoLayoutOrAxeProblem(page);
    wait.release();
    await expect(savingDialog(page)).toHaveCount(0);
    await expect(saveError(page)).toBeVisible();
    server.feedOverride[judgmentName(item)] = readFailed;
    await saveButton(page).click();
    await expect(saveError(page)).toBeVisible();
    await expectNoLayoutOrAxeProblem(page);
    server.feedOverride = { inspections: route => fail(route, 500, 'internal') };
    await page.goto('/history');
    await expect(page.locator('.history-error')).toBeVisible();
    await expectNoLayoutOrAxeProblem(page);
    server.feedOverride = {};
    await page.getByRole('button', { name: '다시 시도' }).click();
    await waitLoaded(page);
    await expectNoLayoutOrAxeProblem(page, { cardNameKnown: width < 1200 });
  });
}
