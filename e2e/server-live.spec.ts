import type { Page, Route } from '@playwright/test';
import { chooseDecision, expect, openUserMenu, test } from './fixtures';
import { expectNoLayoutOrAxeProblem, expectUnconfirmed, fail, feedOf, NOW, open, ph1, ph2, poll, popup, problem, readFailed, sounds, TODAY, type FakeInspection, type FakeServer } from './serverFixtures';

// 서버 모드의 실시간 검수(S-03)와 이상 알림. 백엔드 응답은 serverFixtures.ts가 흉내 낸다.
// 3초마다 묻는 일을 기다리지 않도록 화면의 시계를 고정하고 앞으로 돌린다.

test.use({ signedIn: false, allowedConsole: ['Failed to load resource'] });

test('스냅샷으로 화면을 채우고, 건수는 서버가 센 값을 쓰고, 이미 있던 미확인은 알리지 않는다', async ({ page }) => {
  const server = await open(page, ({ feeds }) => {
    const feed = feeds[ph1.id];
    feed.pouch('match', { quiet: true });
    feed.pouch('anomaly', { quiet: true });
    feed.pouch('unreadable', { quiet: true });
    // 어제 촬영한 미확인은 오늘 건수에는 없고 미확인에는 있다.
    feed.pouch('anomaly', { quiet: true, capturedAt: '2026-12-27T05:00:00Z' });
    feed.seq = 7;
  });
  await expectUnconfirmed(page, 3);
  await expect(page.getByTestId('summary-today')).toHaveText('3');
  // 번호는 검수마다 #0001부터 다시 세므로, 오늘 촬영이 아니면 날짜까지 적는다.
  await expect(page.locator('.review-row').last()).toContainText('2026. 12. 27. 14:00:00');
  await expect(page.locator('.review-row').first()).not.toContainText('2026.');
  await expect(page.getByTestId('summary-suspected')).toHaveText('1');
  await expect(page.getByTestId('topbar-devices')).toHaveText('장비 1/1 연결 · 카메라 켜짐');
  // 개발 서버는 화면을 두 번 붙였다 떼므로(StrictMode) 처음 스냅샷 요청이 두 번일 수 있다. 그 뒤로는 이벤트만 묻는다.
  const before = server.feedCalls().length;
  await poll(page, server, 2);
  await expect(popup(page)).toHaveCount(0);
  expect(await sounds(page)).toBe(0);
  expect(server.feedCalls()[0]).toMatch(/^snapshot/);
  // 첫 확인은 스냅샷의 순번부터 묻는다.
  expect(server.feedCalls().slice(before)).toEqual(Array(2).fill('events?afterSeq=7&limit=100'));
  // 서버가 주지 않는 값(조제 모드·세션 번호)과 가상 값은 보이지 않는다.
  await expect(page.locator('body')).not.toContainText(/시연|1호기|DEMO-|5b6f0a52|개수 판독|undefined|null/);
  for (const name of ['판독 일시정지', '새 처방 시작']) await expect(page.getByRole('button', { name })).toBeDisabled();
});

test('기준을 배우는 중에는 알리지 않고, 뒤늦게 이상으로 바뀌면 알림과 미확인이 1건이다', async ({ page }) => {
  const server = await open(page);
  const feed = feedOf(server);
  const first = feed.pouch('learning');
  feed.pouch('learning');
  await poll(page, server);
  await expect(page.getByTestId('summary-today')).toHaveText('2');
  await expectUnconfirmed(page, 0);
  await expect(popup(page)).toHaveCount(0);

  const updated = feed.update(first, 'anomaly', { detectedCount: 1 });
  await poll(page, server);
  await expect(popup(page)).toContainText('앞서 촬영한 약포지에 확인이 필요합니다');
  await expect(popup(page)).toContainText('#0001');
  await expectUnconfirmed(page, 1);
  await expect(page.getByTestId('summary-suspected')).toHaveText('1');
  await expect.poll(() => sounds(page)).toBe(1);

  // 같은 내용이 새 순번으로 다시 오거나 같은 순번이 또 와도 다시 알리지 않는다.
  await page.getByRole('button', { name: '닫기', exact: true }).click();
  feed.push({ type: 'inspection.updated', inspection: { ...first } });
  await poll(page, server);
  server.feedOverride.events = route => route.fulfill({ json: { events: [updated], nextSeq: feed.seq, hasMore: false } });
  await poll(page, server, 2);
  await expect(popup(page)).toHaveCount(0);
  await expectUnconfirmed(page, 1);
  expect(await sounds(page)).toBe(1);
});

test('촬영하자마자 이상이면 알리고, 다른 약사가 판정하면 알림과 미확인에서 빠진다', async ({ page }) => {
  const server = await open(page);
  const item = feedOf(server).pouch('anomaly');
  await poll(page, server);
  await expect(popup(page)).toContainText('확인이 필요한 약포지가 촬영됐습니다');
  feedOf(server).judge(item);
  await poll(page, server);
  await expect(popup(page)).toHaveCount(0);
  await expectUnconfirmed(page, 0);
});

test('서버가 끊기면 이유와 기준 시각을 알리고, 복구되면 끊긴 사이의 이상을 한 번만 알린다', async ({ page }) => {
  const server = await open(page, ({ feeds }) => { feeds[ph1.id].pouch('match', { quiet: true }); });
  await expectUnconfirmed(page, 0);
  await poll(page, server);
  const snapshots = server.feedCalls('snapshot').length;
  server.feedOverride.events = readFailed;
  await poll(page, server);
  await expect(problem(page)).toContainText('서버가 응답하지 않습니다');
  await expect(problem(page)).toContainText(/화면은 12:00:\d\d 기준/);
  await expect(page.getByTestId('capture-status')).toContainText('실시간 갱신 중단 · 서버 응답 없음');
  feedOf(server).pouch('anomaly');
  await poll(page, server);
  await expectUnconfirmed(page, 0);

  server.feedOverride = {};
  await poll(page, server);
  await expect(problem(page)).toHaveCount(0);
  await expect(popup(page)).toContainText('#0002');
  await expectUnconfirmed(page, 1);
  await page.getByRole('button', { name: '닫기', exact: true }).click();
  await poll(page, server, 2);
  await expect(popup(page)).toHaveCount(0);
  // 끊긴 자리부터 이어서 받았으므로 스냅샷을 다시 받지 않는다.
  expect(server.feedCalls('snapshot')).toHaveLength(snapshots);
});

const failures: [string, (route: Route) => Promise<void>, string][] = [
  ['서버 오류(500)', route => fail(route, 500, 'internal'), '서버 오류로 새 검수 결과를 받지 못하고 있습니다'],
  ['API 대신 화면 HTML', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>AMPI</title>' }), '서버가 보낸 검수 결과를 읽을 수 없습니다'],
  ['약속과 다른 형식', route => route.fulfill({ json: { lastSeq: 0, devices: null } }), '서버가 보낸 검수 결과를 읽을 수 없습니다'],
  ['연결 끊김', readFailed, '서버가 응답하지 않습니다'],
];
for (const [name, respond, title] of failures) {
  test(`첫 스냅샷 실패: ${name}이면 0건으로 보이지 않고 이유를 알린 뒤 스스로 다시 받는다`, async ({ page }) => {
    const server = await open(page, item => { item.feedOverride.snapshot = respond; item.feeds[ph1.id].pouch('anomaly', { quiet: true }); });
    await expect(problem(page)).toContainText(title);
    await expect(page.getByTestId('live-waiting')).toContainText('이상이 없다는 뜻이 아닙니다');
    await expect(page.getByTestId('topbar-unconfirmed')).toHaveText('미확인 확인 중');
    await expect(page.getByTestId('summary-unconfirmed')).toHaveCount(0);
    server.feedOverride = {};
    await poll(page, server);
    await expectUnconfirmed(page, 1);
    await expect(problem(page)).toHaveCount(0);
    await expect(popup(page)).toHaveCount(0);
  });
}

test('브라우저가 오프라인이면 서버 문제와 구분해 알리고, 다시 연결되면 바로 이어서 받는다', async ({ page, context }) => {
  const server = await open(page);
  await expectUnconfirmed(page, 0);
  await context.setOffline(true);
  await expect(problem(page)).toContainText('이 브라우저의 네트워크 연결이 끊겼습니다');
  feedOf(server).pouch('anomaly');
  await context.setOffline(false);
  // 시계를 돌리지 않아도 온라인이 되면 바로 묻는다.
  await expect(popup(page)).toContainText('#0001');
  await expect(problem(page)).toHaveCount(0);
});

test('409면 스냅샷부터 다시 받고, 이미 있던 미확인은 다시 알리지 않고 새로 생긴 것만 알린다', async ({ page }) => {
  const server = await open(page, ({ feeds }) => { feeds[ph1.id].pouch('anomaly', { quiet: true }); feeds[ph1.id].seq = 50; });
  await expectUnconfirmed(page, 1);
  // 서버의 순번이 화면보다 뒤로 돌아갔다(예: 서버 데이터 복원).
  const feed = feedOf(server);
  const snapshots = server.feedCalls('snapshot').length;
  feed.seq = 3;
  feed.pouch('anomaly', { quiet: true });
  await poll(page, server);
  await expect(popup(page)).toContainText('#0002');
  await expectUnconfirmed(page, 2);
  expect(server.feedCalls('snapshot')).toHaveLength(snapshots + 1);
  await page.getByRole('button', { name: '닫기', exact: true }).click();
  await poll(page, server);
  expect(server.feedCalls('events').at(-1)).toContain('afterSeq=3&');
  await expect(popup(page)).toHaveCount(0);
  await expect(problem(page)).toHaveCount(0);
});

test('hasMore면 시계를 기다리지 않고 이어서 받고, 여러 건은 알림 하나로 묶는다', async ({ page }) => {
  const server = await open(page);
  await expectUnconfirmed(page, 0);
  const feed = feedOf(server);
  for (let i = 0; i < 150; i++) feed.pouch(i % 50 === 0 ? 'anomaly' : 'match');
  const before = server.feedCalls('events').length;
  await poll(page, server);
  await expectUnconfirmed(page, 3);
  await expect(page.getByTestId('summary-today')).toHaveText('150');
  await expect(popup(page)).toContainText('새로 확인할 약포지가 3건 있습니다');
  expect(server.feedCalls('events').slice(before, before + 2).map(call => /afterSeq=(\d+)/.exec(call)![1])).toEqual(['0', '100']);
  await page.getByRole('button', { name: '미확인 목록 보기' }).click();
  await expect(page.locator('#unconfirmed-title')).toBeFocused();
});

test('답이 늦으면 요청을 겹쳐 보내지 않는다', async ({ page }) => {
  const server = await open(page);
  await expectUnconfirmed(page, 0);
  let release = () => {};
  const held = new Promise<void>(resolve => { release = resolve; });
  server.feedOverride.events = async route => { await held; await route.fulfill({ json: feedOf(server).page(0, 100) }); };
  await poll(page, server);
  const waiting = server.feedCalls().length;
  await page.clock.fastForward(9_000);
  await page.waitForTimeout(200);
  expect(server.feedCalls()).toHaveLength(waiting);
  release();
  await poll(page, server);
  await expect(problem(page)).toHaveCount(0);
});

test('약국을 바꾸면 이전 약국의 내용을 비우고, 늦게 온 이전 약국의 응답과 알림을 섞지 않는다', async ({ page }) => {
  const server = await open(page, ({ feeds }) => { feeds[ph1.id].pouch('anomaly', { quiet: true }); }, [ph1, ph2]);
  await expectUnconfirmed(page, 1);
  feedOf(server).pouch('anomaly');
  const late = feedOf(server).page(0, 100);
  let release = () => {};
  const held = new Promise<void>(resolve => { release = resolve; });
  let answered = false;
  server.feedOverride.events = async route => {
    await held;
    await route.fulfill({ json: late }).catch(() => undefined);
    answered = true;
  };
  await poll(page, server);
  await openUserMenu(page);
  await page.getByRole('menuitem', { name: '약국 변경' }).click();
  await page.getByRole('button', { name: ph2.name }).click();
  await expect(page.getByTestId('topbar-pharmacy')).toHaveText(ph2.name);
  release();
  await expect.poll(() => answered).toBe(true);
  server.feedOverride = {};
  await expectUnconfirmed(page, 0);
  await expect(page.getByTestId('topbar-devices')).toHaveText('장비 1/1 연결 · 카메라 켜짐');
  await expect(page.locator('main')).toContainText('둘째 장비');
  await expect(page.locator('main')).not.toContainText('조제실 장비');
  await expect(popup(page)).toHaveCount(0);

  // 새 약국의 이상은 알린다.
  feedOf(server, ph2.id).pouch('anomaly');
  await poll(page, server);
  await expect(popup(page)).toContainText('둘째 장비');
});

test('로그아웃하면 확인을 멈추고, 다시 로그인하면 처음 상태에서 시작한다', async ({ page }) => {
  const server = await open(page);
  feedOf(server).pouch('anomaly');
  await poll(page, server);
  await expect(popup(page)).toBeVisible();
  await openUserMenu(page);
  await page.getByRole('menuitem', { name: '로그아웃' }).click();
  await expect(page.getByTestId('login-reason')).toBeVisible();
  const before = server.feedCalls().length;
  await page.clock.fastForward(20_000);
  await page.waitForTimeout(200);
  expect(server.feedCalls()).toHaveLength(before);

  // 새로고침 없이 같은 화면에서 다시 로그인한다.
  await page.getByLabel('이메일').fill('tester@example.com');
  await page.getByLabel('비밀번호', { exact: true }).fill('test-only-password1');
  await page.getByRole('button', { name: '로그인', exact: true }).click();
  await expectUnconfirmed(page, 1);
  await expect(popup(page)).toHaveCount(0);
  expect(server.feedCalls()[before]).toMatch(/^snapshot/);
});

async function expectStoppedByExpiry(page: Page, server: FakeServer) {
  await expect(problem(page)).toContainText('로그인이 만료돼');
  const before = server.feedCalls().length;
  await page.clock.fastForward(20_000);
  await page.waitForTimeout(200);
  expect(server.feedCalls()).toHaveLength(before);
}

test('로그인이 만료되면 만료 창을 띄우고 확인을 멈춘다', async ({ page }) => {
  const server = await open(page);
  await expectUnconfirmed(page, 0);
  server.signedIn = false;
  await poll(page, server);
  await expect(page.getByTestId('session-expired')).toBeVisible();
  await expectStoppedByExpiry(page, server);
});

test('다른 탭에서 약국을 바꿨으면 이 탭도 따라가고 이유를 알린다', async ({ page }) => {
  const server = await open(page, ({ feeds }) => { feeds[ph2.id].pouch('anomaly', { quiet: true }); }, [ph1, ph2]);
  await expectUnconfirmed(page, 0);
  server.selected = ph2.id;
  await poll(page, server);
  await expect(page.getByTestId('topbar-pharmacy')).toHaveText(ph2.name);
  await expect(page.locator('.flash-notice')).toContainText(`약국이 바뀌어 이 화면도 ${ph2.name}`);
  await expectUnconfirmed(page, 1);
  await expect(popup(page)).toHaveCount(0);
  await expect(problem(page)).toHaveCount(0);
});

test('약국이 달라진 이유가 다른 사람의 로그인이면, 그 사람으로 바뀌지 않고 만료로 알린 뒤 확인을 멈춘다', async ({ page }) => {
  const server = await open(page, () => {}, [ph1, ph2]);
  await expectUnconfirmed(page, 0);
  server.email = 'second@example.com';
  server.selected = ph2.id;
  await poll(page, server);
  await expect(page.getByTestId('session-expired')).toBeVisible();
  await expect(page.getByTestId('topbar-pharmacy')).toHaveText(ph1.name);
  await expectStoppedByExpiry(page, server);
});

test('다른 탭에서 약국을 바꿔도, 그 약국에서 고른 장비를 보여 준다', async ({ page }) => {
  const server = await open(page, ({ feeds }) => {
    const feed = feeds[ph2.id];
    feed.devices.push({ id: 'second-device', name: '둘째 장비 2', session: feed.session(), status: feed.status() });
  }, [ph1, ph2]);
  const card = (id: unknown) => page.getByTestId(`device-card-${String(id)}`);
  const follow = async (to: typeof ph1) => {
    server.selected = to.id;
    await poll(page, server);
    await expect(page.getByTestId('topbar-pharmacy')).toHaveText(to.name);
  };
  await follow(ph2);
  await card('second-device').click();
  await follow(ph1);
  await card(feedOf(server).devices[0].id).click();
  await follow(ph2);
  await expect(card('second-device')).toHaveAttribute('aria-pressed', 'true');
});

test('볼 수 없는 약국이면 서버 끊김과 구분해 알린다', async ({ page }) => {
  const server = await open(page);
  await expectUnconfirmed(page, 0);
  server.feedOverride.events = route => fail(route, 404, 'pharmacy_not_found');
  await poll(page, server);
  await expect(problem(page)).toContainText('이 약국의 검수 결과를 볼 수 있는지 확인하지 못했습니다');
});

test('이미지는 약포지와 장비의 마스킹이 모두 정상일 때만 요청하고, 열지 못하면 이유를 적는다', async ({ page }) => {
  const server = await open(page, ({ feeds }) => { feeds[ph1.id].pouch('match', { quiet: true }); });
  const feed = feedOf(server);
  const image = page.locator('.capture-image');
  const imageCalls = () => server.calls.filter(call => call.path.endsWith('/images/top')).length;
  await expect(image).toHaveCount(1);
  feed.setMasking(0, 'failed');
  await poll(page, server);
  await expect(page.getByTestId('masking-blocked')).toContainText('장비 마스킹 실패');
  await expect(image).toHaveCount(0);
  feed.setMasking(0, 'unknown');
  await poll(page, server);
  await expect(page.getByTestId('masking-blocked')).toContainText('장비 마스킹 상태 확인 불가');

  // 장비는 정상이지만 약포지의 마스킹을 모르면, 주소가 와도 요청하지 않는다.
  const before = imageCalls();
  feed.pouch('match', { image: { url: '/api/v1/pharmacies/x/images/top', maskingStatus: 'unknown' } });
  feed.setMasking(0, 'ok');
  await poll(page, server);
  await expect(page.getByTestId('capture-meta')).toContainText('#0002');
  await expect(page.getByTestId('masking-blocked')).toContainText('마스킹 상태 확인 불가');
  await expect(image).toHaveCount(0);
  expect(imageCalls()).toBe(before);

  feed.pouch('match', { image: { url: '/api/v1/pharmacies/missing', maskingStatus: 'ok' } });
  await poll(page, server);
  await expect(page.getByTestId('image-failed')).toContainText('이미지를 불러오지 못했습니다');
});

test('장비가 끊기면 중단을, 돌아오면 복구를 알리고, 서버 연결 띠와 섞지 않는다', async ({ page }) => {
  const server = await open(page);
  await expectUnconfirmed(page, 0);
  const feed = feedOf(server);
  const id = feed.devices[0].id as string;
  feed.setDevice(0, { connection: 'offline', maskingStatus: 'unknown', offlineSince: NOW, components: { camera: 'waiting', edge: 'disconnected', server: 'waiting' } });
  await poll(page, server);
  await expect(page.getByTestId(`device-outage-${id}`)).toContainText('Edge PC 연결 끊김');
  await expect(page.getByTestId('topbar-devices')).toContainText('검수 중단');
  await expect(problem(page)).toHaveCount(0);
  feed.setDevice(0, {});
  await poll(page, server);
  await expect(page.getByTestId(`device-outage-${id}`)).toHaveCount(0);
  await expect(page.getByTestId(`device-recovered-${id}`)).toBeVisible();
});

test('다른 장비가 연결 대기 중이면 계속 검수한다고 적지 않는다', async ({ page }) => {
  const server = await open(page, ({ feeds }) => {
    const feed = feeds[ph1.id];
    const waiting = { camera: 'waiting', edge: 'waiting', server: 'waiting' };
    feed.devices[0].status = feed.status({ connection: 'offline', maskingStatus: 'unknown', offlineSince: NOW, components: { ...waiting, edge: 'disconnected' } });
    feed.devices.push({ id: 'waiting-device', name: '대기 장비', session: null, status: feed.status({ connection: 'connecting', maskingStatus: 'unknown', components: waiting }) });
  });
  const outage = page.getByTestId(`device-outage-${feedOf(server).devices[0].id as string}`);
  await expect(outage).toContainText('지금 검수되지 않습니다');
  await expect(outage).not.toContainText('다른 장비는 계속 검수합니다');
  feedOf(server).setDevice(1, {});
  await poll(page, server);
  await expect(outage).toContainText('다른 장비는 계속 검수합니다');
});

test('끊긴 장비가 돌아오면, 끊긴 동안 막혔던 이미지를 다시 보여 준다', async ({ page }) => {
  const server = await open(page, ({ feeds }) => {
    const feed = feeds[ph1.id];
    feed.devices[0].status = feed.status({ connection: 'offline', maskingStatus: 'unknown', offlineSince: NOW, components: { camera: 'waiting', edge: 'disconnected', server: 'waiting' } });
    feed.pouch('match', { quiet: true, image: { url: null, maskingStatus: 'unknown' } });
  });
  await expect(page.getByTestId('masking-blocked')).toBeVisible();
  const feed = feedOf(server);
  feed.items[0].image = { url: `/api/v1/pharmacies/${ph1.id}/inspections/1/images/top`, maskingStatus: 'ok' };
  // 서버는 장비 상태를 먼저, 마스킹 상태를 나중에 보낸다. 둘 다 이미 정상이다.
  feed.setDevice(0, {});
  feed.setMasking(0, 'ok');
  await poll(page, server);
  await expect(page.locator('.capture-image')).toHaveCount(1);
});

test('스냅샷을 다시 받는 사이 장비가 돌아왔어도 복구를 알린다', async ({ page }) => {
  const server = await open(page, ({ feeds }) => {
    const feed = feeds[ph1.id];
    feed.seq = 50;
    feed.devices[0].status = feed.status({ connection: 'offline', maskingStatus: 'unknown', offlineSince: NOW, components: { camera: 'waiting', edge: 'disconnected', server: 'waiting' } });
  });
  const feed = feedOf(server);
  const id = feed.devices[0].id as string;
  await expect(page.getByTestId(`device-outage-${id}`)).toBeVisible();
  feed.seq = 3;
  feed.devices[0].status = feed.status();
  await poll(page, server);
  await expect(page.getByTestId(`device-outage-${id}`)).toHaveCount(0);
  await expect(page.getByTestId(`device-recovered-${id}`)).toContainText('미검수 약포지를 확인하세요');
});

test('답을 기다리는 중에 온라인이 되면, 그 요청이 실패해도 바로 다시 묻는다', async ({ page }) => {
  const server = await open(page);
  await expectUnconfirmed(page, 0);
  let release = () => {};
  const held = new Promise<void>(resolve => { release = resolve; });
  server.feedOverride.events = async route => { await held; await route.abort(); };
  await poll(page, server);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  delete server.feedOverride.events;
  feedOf(server).pouch('anomaly');
  release();
  await expect(popup(page)).toContainText('#0001', { timeout: 2_000 });
  await expect(problem(page)).toHaveCount(0);
});

test('진행 중인 검수가 없는 장비와 장비가 없는 약국을 꾸며 내지 않고 적는다', async ({ page }) => {
  const server = await open(page, ({ feeds }) => { feeds[ph1.id].devices[0].session = null; });
  await expect(page.getByTestId(`device-card-${feedOf(server).devices[0].id as string}`)).toContainText('진행 중인 검수가 없습니다');
  await expect(page.getByTestId('capture-status')).toContainText('진행 중인 검수가 없습니다');
  feedOf(server).devices = [];
  await page.reload();
  await expect(page.locator('main')).toContainText('등록된 장비가 없습니다');
  await expect(page.getByTestId('topbar-devices')).toHaveText('등록된 장비 없음');
});

test('화면이 모르는 장비의 약포지가 오면 스냅샷을 다시 받아 장비를 채운다', async ({ page }) => {
  const server = await open(page);
  await expectUnconfirmed(page, 0);
  const feed = feedOf(server);
  feed.devices.push({ id: 'new-device', name: '새 장비', session: feed.session(), status: feed.status() });
  feed.pouch('anomaly', { device: 1 });
  await poll(page, server);
  await expect(page.getByTestId('device-card-new-device')).toBeVisible();
  await expect(popup(page)).toContainText('새 장비');
  await expectUnconfirmed(page, 1);
});

test('미확인이 많으면 최신부터 보이고, 이전 미확인을 이어서 받아도 알리지 않는다', async ({ page }) => {
  const server = await open(page, ({ feeds }) => {
    // 최근 촬영 100건에 들지 않는 옛 미확인
    for (let i = 0; i < 45; i++) feeds[ph1.id].pouch('anomaly', { quiet: true });
    for (let i = 0; i < 100; i++) feeds[ph1.id].pouch('match', { quiet: true });
  });
  await expectUnconfirmed(page, 45);
  const rows = page.locator('.review-row');
  await expect(rows).toHaveCount(20);
  await expect(page.getByText('최신 20건만 표시했습니다.')).toBeVisible();
  server.feedOverride.unconfirmed = readFailed;
  await page.getByRole('button', { name: '이전 미확인 더 보기' }).click();
  await expect(page.getByText('이전 미확인을 받지 못했습니다')).toBeVisible();
  server.feedOverride = {};
  await page.getByRole('button', { name: '이전 미확인 더 보기' }).click();
  await expect(rows).toHaveCount(45);
  await expect(page.getByRole('button', { name: '이전 미확인 더 보기' })).toHaveCount(0);
  await poll(page, server);
  await expect(popup(page)).toHaveCount(0);
  expect(await sounds(page)).toBe(0);
});

/** 최근 촬영 100건에 들지 않는 옛 미확인 45건. 처음에는 20건만 보인다. */
function manyUnconfirmed({ feeds }: FakeServer) {
  for (let i = 0; i < 45; i++) feeds[ph1.id].pouch('anomaly', { quiet: true });
  for (let i = 0; i < 100; i++) feeds[ph1.id].pouch('match', { quiet: true });
}

/** 장비 마스킹이 잠시 막혔다 풀리면 스냅샷을 다시 받는다. */
async function resnapshot(page: Page, server: FakeServer) {
  const before = server.feedCalls('snapshot').length;
  feedOf(server).setMasking(0, 'failed');
  feedOf(server).setMasking(0, 'ok');
  await poll(page, server);
  await expect.poll(() => server.feedCalls('snapshot').length).toBe(before + 1);
}

test('스냅샷을 다시 받아도, 더 불러온 이전 미확인이 목록에 남고 알리지 않는다', async ({ page }) => {
  const server = await open(page, manyUnconfirmed);
  const rows = page.locator('.review-row');
  await page.getByRole('button', { name: '이전 미확인 더 보기' }).click();
  await expect(rows).toHaveCount(45);
  const feed = feedOf(server);
  // 그사이 판정된 건은 되살아나지 않는다.
  feed.items[0].judgment = { decision: 'error', errorType: 'missing', memo: '', actionDone: true, judgedBy: '다른약사', judgedAt: NOW };
  await resnapshot(page, server);
  await poll(page, server);
  await expect(rows).toHaveCount(44);
  await expect(popup(page)).toHaveCount(0);
});

/** 처음 화면에는 없는 오래된 약포지 한 개(기준을 배우는 중)와 manyUnconfirmed */
async function openWithOldLearning(page: Page) {
  let old!: FakeInspection;
  const server = await open(page, server => { old = feedOf(server).pouch('learning', { quiet: true }); manyUnconfirmed(server); });
  await expect(page.locator('.review-row')).toHaveCount(20);
  return { server, old, more: page.getByRole('button', { name: '이전 미확인 더 보기' }) };
}

test('방금 이상으로 바뀐 약포지를 "이전 미확인 더 보기"로 먼저 받아도, 한 번 알린다', async ({ page }) => {
  const { server, old, more } = await openWithOldLearning(page);
  feedOf(server).update(old, 'anomaly');
  await more.click();
  await expect(page.locator('.review-row')).toHaveCount(46);
  await expect(popup(page)).toHaveCount(0);
  await poll(page, server);
  await expect(popup(page)).toContainText(String(old.sequenceNo));
  await page.getByRole('button', { name: '닫기' }).click();
  await expect(popup(page)).toHaveCount(0);
  // 이미 알린 약포지의 내용이 다시 바뀌어도 또 알리지 않는다.
  feedOf(server).update(old, 'anomaly', { detectedCount: 2 });
  await poll(page, server);
  await expect(popup(page)).toHaveCount(0);
  expect(await sounds(page)).toBe(1);
});

test('목록으로 먼저 본 새 이상을 판정했으면, 뒤늦게 온 이벤트로 다시 알리지 않는다', async ({ page }) => {
  const { server, old, more } = await openWithOldLearning(page);
  const feed = feedOf(server);
  feed.update(old, 'anomaly');
  await more.click();
  await expect(page.locator('.review-row')).toHaveCount(46);
  // 판정을 저장하면 바로 다시 묻는다. 그 답에 판정 전의 이벤트만 온다.
  const late = feed.page(feed.seq - 1, 100);
  await page.locator('.review-row').last().getByRole('link').click();
  await chooseDecision(page, 'AI 오검출');
  await page.getByLabel('메모').fill('확인함');
  server.feedOverride.events = route => route.fulfill({ json: late });
  await page.getByRole('button', { name: /판정 저장$/ }).click();
  await expect(page).toHaveURL(/\/live$/);
  await poll(page, server);
  delete server.feedOverride.events;
  await poll(page, server);
  await expectUnconfirmed(page, 45);
  await expect(popup(page)).toHaveCount(0);
  expect(await sounds(page)).toBe(0);
});

test('"이전 미확인 더 보기"로 받은 옛 미확인은, 나중에 내용이 바뀌어도 새 이상으로 알리지 않는다', async ({ page }) => {
  const { server, more } = await openWithOldLearning(page);
  await more.click();
  await expect(page.locator('.review-row')).toHaveCount(45);
  await poll(page, server, 2);
  feedOf(server).update(feedOf(server).items[1], 'anomaly', { detectedCount: 2 });
  await poll(page, server);
  await expectUnconfirmed(page, 45);
  await expect(popup(page)).toHaveCount(0);
});

test('스냅샷을 다시 받는 사이 이상으로 바뀐 오래된 약포지도 한 번 알린다', async ({ page }) => {
  const { server, old, more } = await openWithOldLearning(page);
  // 보고 있던 가장 오래된 미확인까지만 다시 받는다. 그보다 오래된 것이 같은 페이지에 딸려 오게 한다.
  const feed = feedOf(server);
  server.feedOverride.unconfirmed = route => route.fulfill({ json: feed.unconfirmed(10, new URL(route.request().url()).searchParams.get('afterId')) });
  await more.click();
  await expect(page.locator('.review-row')).toHaveCount(30);
  server.feedOverride.unconfirmed = route => {
    // 스냅샷을 만든 뒤, 이어 받는 목록을 만들기 전에 바뀐다.
    delete server.feedOverride.unconfirmed;
    feed.update(old, 'anomaly');
    return route.fulfill({ json: feed.unconfirmed(100, new URL(route.request().url()).searchParams.get('afterId')) });
  };
  await resnapshot(page, server);
  await expect(page.locator('.review-row')).toHaveCount(46);
  await poll(page, server);
  await expect(popup(page)).toContainText(String(old.sequenceNo));
  expect(await sounds(page)).toBe(1);
});

test('이전 미확인을 다시 받지 못해도, 실시간 갱신은 멈추지 않는다', async ({ page }) => {
  const server = await open(page, manyUnconfirmed);
  await page.getByRole('button', { name: '이전 미확인 더 보기' }).click();
  await expect(page.locator('.review-row')).toHaveCount(45);
  server.feedOverride.unconfirmed = route => fail(route, 404, 'unconfirmed_cursor_not_found');
  await resnapshot(page, server);
  feedOf(server).pouch('anomaly');
  await poll(page, server);
  await expect(popup(page)).toContainText('#0146');
  await expect(problem(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: '이전 미확인 더 보기' })).toBeVisible();
});

test('이전 미확인의 다음 위치가 앞으로 가지 않으면, 끝없이 요청하지 않고 새 이상을 계속 알린다', async ({ page }) => {
  const server = await open(page, manyUnconfirmed);
  const rows = page.locator('.review-row');
  const more = page.getByRole('button', { name: '이전 미확인 더 보기' });
  await expect(rows).toHaveCount(20);
  // 이미 준 약포지와, 보낸 위치를 그대로 돌려준다.
  const stuck = (route: Route) => route.fulfill({ json: { ...feedOf(server).unconfirmed(20, null), nextAfterId: new URL(route.request().url()).searchParams.get('afterId') } });
  server.feedOverride.unconfirmed = stuck;
  await more.click();
  await expect(page.getByText('이전 미확인을 받지 못했습니다')).toBeVisible();
  delete server.feedOverride.unconfirmed;
  await more.click();
  await expect(rows).toHaveCount(45);
  server.feedOverride.unconfirmed = stuck;
  await resnapshot(page, server);
  feedOf(server).pouch('anomaly');
  await poll(page, server);
  await expect(popup(page)).toContainText('#0146');
});

const imageLoaded = (page: Page) => page.locator('.capture-image').evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0);

/** 사진 요청만 실패해 안내가 뜬 화면까지 간다. */
async function openWithFailedImage(page: Page) {
  const key = `GET /api/v1/pharmacies/${ph1.id}/inspections/${ph1.id}-pouch-1/images/top`;
  const server = await open(page, server => {
    feedOf(server).pouch('match', { quiet: true });
    server.override[key] = readFailed;
  });
  await expect(page.getByTestId('image-failed')).toBeVisible();
  return { server, restore: () => { delete server.override[key]; } };
}

test('사진을 받지 못하면 다시 시도할 수 있고, 키보드 위치를 잃지 않는다', async ({ page }) => {
  const { restore } = await openWithFailedImage(page);
  const retry = page.getByRole('button', { name: '사진 다시 시도' });
  await retry.press('Enter');
  await expect(retry).toBeFocused();
  restore();
  await retry.press('Enter');
  await expect.poll(() => imageLoaded(page)).toBe(true);
  await expect(page.locator('.capture-image')).toBeFocused();
});

test('사진을 받지 못한 뒤 연결이 돌아오면 스스로 다시 받는다', async ({ page }) => {
  const { server, restore } = await openWithFailedImage(page);
  server.feedOverride.events = readFailed;
  await poll(page, server);
  await expect(problem(page)).toBeVisible();
  restore();
  delete server.feedOverride.events;
  await poll(page, server);
  await expect(problem(page)).toHaveCount(0);
  await expect.poll(() => imageLoaded(page)).toBe(true);
});

test('AbortSignal.any와 timeout이 없는 브라우저에서도 실시간 검수가 열리고 로그아웃된다', async ({ page }) => {
  await page.addInitScript(() => {
    Reflect.deleteProperty(AbortSignal, 'any');
    Reflect.deleteProperty(AbortSignal, 'timeout');
  });
  const server = await open(page, ({ feeds }) => { feeds[ph1.id].pouch('anomaly', { quiet: true }); });
  await expectUnconfirmed(page, 1);
  await expect(problem(page)).toHaveCount(0);
  await openUserMenu(page);
  await page.getByRole('menuitem', { name: '로그아웃' }).click();
  await expect(page.getByTestId('login-reason')).toHaveText('로그아웃했습니다.');
  await expect.poll(() => server.signedIn).toBe(false);
  await expect(page.getByTestId('logout-failed')).toHaveCount(0);
});

test('서버가 답하지 않으면 10초 뒤 끊긴 것으로 알린다', async ({ page }) => {
  const server = await open(page);
  await expectUnconfirmed(page, 0);
  server.feedOverride.events = () => new Promise(() => {});
  await poll(page, server);
  await expect(problem(page)).toHaveCount(0);
  await page.clock.fastForward(10_000);
  await expect(problem(page)).toBeVisible();
});

test('자정이 지나면 오늘 건수를 다시 받는다', async ({ page }) => {
  const server = await open(page, ({ feeds }) => { feeds[ph1.id].pouch('match', { quiet: true }); }, [ph1], `${TODAY}T14:59:00Z`); // 한국 시간 23시 59분
  await expect(page.getByTestId('summary-today')).toHaveText('1');
  feedOf(server).day = '2026-12-29';
  await page.clock.fastForward(90_000);
  await poll(page, server);
  await expect(page.getByTestId('summary-today')).toHaveText('0');
});

for (const [width, height] of [[1440, 900], [768, 1024], [390, 844]]) {
  test(`${width}px: 채워진 화면·알림·끊김에서 가로로 넘치지 않고 접근성 위반이 없다`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const check = () => expectNoLayoutOrAxeProblem(page);
    const server = await open(page, item => { for (let i = 0; i < 25; i++) item.feeds[ph1.id].pouch('anomaly', { quiet: true }); });
    await expectUnconfirmed(page, 25);
    await check();
    feedOf(server).pouch('anomaly');
    await poll(page, server);
    await expect(popup(page)).toBeVisible();
    server.feedOverride.events = readFailed;
    await poll(page, server);
    await expect(problem(page)).toBeVisible();
    await check();
    server.feedOverride = { snapshot: readFailed, events: readFailed };
    await page.reload();
    await expect(page.getByTestId('live-waiting')).toContainText('이상이 없다는 뜻이 아닙니다');
    await check();
  });
}
