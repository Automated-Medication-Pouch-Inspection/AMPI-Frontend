import type { Page } from '@playwright/test';
import { chooseDecision, expect, openDevPanel, pick, setHistoryDelay, softNavigate, test, waitLoaded } from './fixtures';

// 서버 연결 2단계: 이상 판단 규칙(D-021).
// 서버는 새 검수의 첫 약포지로 기준 수량을 배운다. 배우는 동안은 이상이 아니고, 기준이 정해지면 앞의 약포지를 다시 판정해 알린다.
// 개발용 패널로 가상 서버를 조작한다. 이벤트는 기본 300ms 뒤에 화면에 반영된다. 처음 미확인은 3건이다.

const badge = (page: Page) => page.getByTestId('topbar-unconfirmed');
const popup = (page: Page) => page.getByTestId('alert-popup');
const sounds = (page: Page) => page.getByTestId('sound-plays');
const reviewRow = (page: Page, no: string) => page.locator('.review-row').filter({ hasText: no });
const tile = (page: Page, no: string) => page.locator('.timeline li').filter({ hasText: no });

async function press(page: Page, name: string) {
  await openDevPanel(page);
  await page.getByRole('button', { name, exact: true }).click();
}

/** 가상 서버가 보낸 이벤트를 화면이 모두 받을 때까지 기다린다. "알림이 없다"를 너무 일찍 확인하지 않게 한다. */
async function settled(page: Page) {
  await expect(async () => {
    const [, published, received] = (await page.getByTestId('realtime-status').textContent())!.match(/발행 (\d+)건 · 화면 수신 #(\d+)/)!;
    expect(Number(published)).toBeGreaterThan(0);
    expect(received).toBe(published);
  }).toPass({ timeout: 5000 });
}

async function expectUnconfirmed(page: Page, count: number) {
  await expect(badge(page)).toHaveAttribute('aria-label', `미확인 ${count}건`);
  await expect(page.getByTestId('summary-unconfirmed')).toHaveText(String(count));
  await expect(page.getByTestId('list-unconfirmed')).toHaveText(String(count));
}

/** 1호기에서 기준을 배우며 #0145(정상 개수), #0146(1정 부족)을 촬영한다. */
async function learnTwo(page: Page) {
  await press(page, '1호기 새 검수: 기준 배우기 시작');
  await press(page, '1호기 촬영: 개수 일치');
  await press(page, '1호기 촬영: 이상 가능성');
  await settled(page);
}

test.describe('기준을 배우는 중', () => {
  test('알림 0건, 미확인 0건 추가', async ({ page }) => {
    await page.goto('/live');
    await learnTwo(page);
    await expect(tile(page, '#0146')).toBeVisible();
    await expectUnconfirmed(page, 3);
    await expect(popup(page)).toHaveCount(0);
    await expect(sounds(page)).toHaveText('0');
  });

  test('실시간 검수·판정 화면·이력에 "기준을 배우는 중"으로 표시하고 빈 값을 숫자처럼 적지 않음', async ({ page }) => {
    await page.goto('/live');
    await learnTwo(page);
    await expect(tile(page, '#0146')).toContainText('기준을 배우는 중');
    await expect(tile(page, '#0146')).not.toContainText('미확인');
    await expect(page.getByTestId('capture-meta')).toContainText('기준을 배우는 중');
    await expect(page.locator('main')).not.toContainText('null');

    await tile(page, '#0146').getByRole('link').click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('1호기 · #0146 약포지 판정');
    await expect(page.locator('.detail-list')).toContainText('기준을 배우는 중');
    await expect(page.getByRole('form', { name: /^약사 판정/ })).toHaveCount(0);
    await expect(page.getByRole('note')).toContainText('기준이 정해지면 다시 비교합니다');
    await expect(page.getByRole('note')).not.toContainText('개수 일치');
    await expect(page.locator('main')).not.toContainText('null');

    await softNavigate(page, '/history');
    await waitLoaded(page);
    const row = page.locator('tr.ant-table-row').filter({ hasText: '#0146' });
    await expect(row).toContainText('기준을 배우는 중');
    await expect(row).toContainText('— / 2');
    await expect(row).not.toContainText('미확인');
    await softNavigate(page, '/history?unconfirmed=1');
    await waitLoaded(page);
    await expect(page.locator('#history-result-title')).toContainText('3건');
  });

  test('판독 불가는 배우는 중에도 바로 알리고, 기준이 정해져도 다시 알리지 않음', async ({ page }) => {
    await page.goto('/live');
    await press(page, '1호기 새 검수: 기준 배우기 시작');
    await press(page, '1호기 촬영: 판독 불가');
    await expect(popup(page)).toContainText('AI 판독 불가 · 기준 미확정 · 검출 —');
    await expectUnconfirmed(page, 4);
    await popup(page).getByRole('button', { name: '닫기' }).click();
    await press(page, '1호기 기준 정해짐');
    await settled(page);
    await expect(tile(page, '#0145')).toContainText(/기준 \d · 검출 —/);
    await expectUnconfirmed(page, 4);
    await expect(popup(page)).toHaveCount(0);
    await expect(sounds(page)).toHaveText('1');
  });
});

test.describe('결과가 뒤늦게 바뀜(inspection.updated)', () => {
  test('이상으로 바뀐 약포지: 알림 1건, 미확인 1건 추가', async ({ page }) => {
    await page.goto('/live');
    await learnTwo(page);
    await press(page, '1호기 기준 정해짐');
    await expect(popup(page)).toContainText('앞서 촬영한 약포지에 확인이 필요합니다');
    await expect(popup(page)).toContainText('1호기 · #0146');
    await expect(popup(page)).toContainText('AI 이상 가능성 · 기준 3정 · 검출 2');
    await settled(page);
    await expectUnconfirmed(page, 4);
    await expect(sounds(page)).toHaveText('1');
    await expect(reviewRow(page, '#0146')).toContainText('정제 부족 의심 · 기준 3정 · 검출 2정');
    await expect(tile(page, '#0145')).toContainText('AI 개수 일치');
  });

  test('같은 이벤트가 다시 와도 알림은 한 번', async ({ page }) => {
    await page.goto('/live');
    await learnTwo(page);
    await press(page, '1호기 기준 정해짐');
    await popup(page).getByRole('button', { name: '닫기' }).click();
    await page.waitForTimeout(1100); // 연속 알림음 묶음 간격이 지난 뒤에도 울리지 않아야 한다
    await press(page, '마지막 결과 변경 다시 보내기(중복)');
    await settled(page);
    await expect(popup(page)).toHaveCount(0);
    await expect(sounds(page)).toHaveText('1');
    await expectUnconfirmed(page, 4);
  });

  test('먼저 저장된 판정을 늦게 온 변경이 지우지 않고, 다시 알리지 않음', async ({ page }) => {
    await page.goto('/live');
    await learnTwo(page);
    await press(page, '1호기 기준 정해짐');
    await popup(page).getByRole('button', { name: '약포지 확인' }).click();
    await chooseDecision(page, '실제 오류');
    await pick(page, 'error-type', '정제 부족');
    await page.getByRole('button', { name: '판정 저장' }).click();
    await expect(page).toHaveURL(/\/live$/);
    await expectUnconfirmed(page, 3);
    await page.waitForTimeout(1100);
    await press(page, '마지막 결과 변경 다시 보내기(중복)'); // 판정 전 내용(이전 version)
    await settled(page);
    await expect(tile(page, '#0146')).toContainText('실제 오류');
    await expectUnconfirmed(page, 3);
    await expect(popup(page)).toHaveCount(0);
    await expect(sounds(page)).toHaveText('1');
  });

  test('브라우저가 끊긴 동안 바뀐 결과도 재연결 뒤 알림', async ({ page, context }) => {
    await page.goto('/live');
    await learnTwo(page);
    await context.setOffline(true);
    await press(page, '1호기 기준 정해짐');
    await page.waitForTimeout(600);
    await expect(popup(page)).toHaveCount(0);
    await context.setOffline(false);
    await expect(popup(page)).toContainText('1호기 · #0146');
    await expectUnconfirmed(page, 4);
  });

  test('보고 있던 약포지가 이상으로 바뀌면 바로 판정할 수 있고, 저장하면 들어온 화면으로 복귀', async ({ page }) => {
    await page.goto('/live');
    await learnTwo(page);
    await tile(page, '#0146').getByRole('link').click();
    await expect(page.getByRole('note')).toBeVisible();
    await press(page, '1호기 기준 정해짐');
    await expect(page.getByRole('form', { name: /^약사 판정/ })).toBeVisible();
    await expect(page.locator('.detail-list')).toContainText('기준 3정 · 검출 2');
    // 이미 그 화면에 있으므로 이동하지 않고 알림만 닫는다. 복귀할 곳이 자기 자신으로 바뀌면 안 된다.
    await popup(page).getByRole('button', { name: '약포지 확인' }).click();
    await expect(popup(page)).toHaveCount(0);
    await expect(page.getByRole('link', { name: /^← / })).toHaveAttribute('href', '/live');
    await chooseDecision(page, 'AI 오검출');
    await page.getByRole('button', { name: '판정 저장' }).click();
    await expect(page).toHaveURL(/\/live$/);
    await expectUnconfirmed(page, 3);
  });
});

test.describe('기준 미확정', () => {
  test('기준 없이 검수가 끝나면 미확인이 되고, 부족·과다로 적지 않음', async ({ page }) => {
    await page.goto('/live');
    await learnTwo(page);
    await press(page, '1호기 기준 없이 검수 끝남');
    await expect(popup(page)).toContainText('새로 확인할 약포지가 2건 있습니다');
    await settled(page);
    await expectUnconfirmed(page, 5);
    await expect(sounds(page)).toHaveText('1'); // 한꺼번에 바뀌면 소리는 한 번
    await expect(reviewRow(page, '#0146')).toContainText('기준 미확정 · 검출 2정 · 약사 확인 필요');
    await expect(reviewRow(page, '#0146')).not.toContainText(/부족|과다|null/);
    await expect(page.locator('.summary-card.emphasis')).toContainText('판독 불가 1건 · 기준 미확정 2건 포함');
  });

  test('판정할 수 있고, 저장하면 미확인에서 빠짐', async ({ page }) => {
    await page.goto('/live');
    await learnTwo(page);
    await press(page, '1호기 기준 없이 검수 끝남');
    await popup(page).getByRole('button', { name: '닫기' }).click();
    await reviewRow(page, '#0145').getByRole('link').click();
    await expect(page.locator('.detail-list')).toContainText('기준 미확정');
    await chooseDecision(page, 'AI 오검출');
    await page.getByRole('button', { name: '판정 저장' }).click();
    await expect(page).toHaveURL(/\/live$/);
    await expectUnconfirmed(page, 4);
    await setHistoryDelay(page, 0);
    await softNavigate(page, '/history?unconfirmed=1');
    await waitLoaded(page);
    await expect(page.locator('#history-result-title')).toContainText('4건');
  });
});

for (const [width, height] of [[1440, 900], [768, 1024], [390, 844]]) {
  test(`${width}px · 배우는 중·기준 미확정 문구가 화면 폭을 넘지 않음`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/live');
    const checkWidth = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await learnTwo(page);
    await checkWidth();
    await press(page, '1호기 기준 없이 검수 끝남');
    await expect(popup(page)).toBeVisible();
    await checkWidth();
    await popup(page).getByRole('button', { name: '닫기' }).click();
    await reviewRow(page, '#0146').getByRole('link').click();
    await expect(page.locator('.detail-list')).toContainText('기준 미확정');
    await checkWidth();
  });
}
