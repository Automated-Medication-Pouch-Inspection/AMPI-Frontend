import type { Page } from '@playwright/test';
import { expect, setDevCheckbox, test } from './fixtures';

// S-03 배치(Figma S-03): PC(1440×900) 첫 화면에서 미확인 목록이 보인다. 왼쪽 미확인 목록, 오른쪽 최신 촬영·최근 판정.

const box = async (page: Page, selector: string) => (await page.locator(selector).boundingBox())!;

test.describe('S-03 실시간 검수 배치', () => {
  test('첫 화면에서 스크롤하지 않아도 미확인 약포지와 첫 확인 버튼이 보인다', async ({ page }) => {
    await page.goto('/live');
    await expect(page.locator('#unconfirmed-title')).toBeInViewport();
    await expect(page.getByRole('link', { name: '1호기 #0142 약포지 확인' })).toBeInViewport();
  });

  test('미확인 목록은 왼쪽, 최신 촬영과 최근 판정은 오른쪽에 차례로', async ({ page }) => {
    await page.goto('/live');
    const list = await box(page, 'section[aria-labelledby="unconfirmed-title"]');
    const latest = await box(page, 'section[aria-labelledby="latest-capture-title"]');
    const recent = await box(page, 'section[aria-labelledby="timeline-title"]');
    expect(list.x + list.width).toBeLessThanOrEqual(latest.x);
    expect(Math.abs(list.y - latest.y)).toBeLessThan(2);
    expect(Math.abs(latest.x - recent.x)).toBeLessThan(2);
    expect(recent.y).toBeGreaterThan(latest.y + latest.height);
    // 키보드 순서도 미확인 목록이 먼저다.
    const order = await page.evaluate(() => {
      const ids = ['unconfirmed-title', 'latest-capture-title'].map(id => document.getElementById(id)!);
      return ids[0].compareDocumentPosition(ids[1]) & Node.DOCUMENT_POSITION_FOLLOWING;
    });
    expect(order).toBeTruthy();
  });

  test('촬영 사진은 낮게, 잘리지 않게 보인다. 판정 화면의 사진은 그대로 크다', async ({ page }) => {
    await page.goto('/live');
    const photo = page.locator('section[aria-labelledby="latest-capture-title"] img');
    await expect(photo).toHaveCSS('object-fit', 'contain');
    expect((await photo.boundingBox())!.height).toBe(220);
    await page.getByRole('link', { name: '1호기 #0142 약포지 확인' }).click();
    expect((await page.locator('.viewer-canvas img').first().boundingBox())!.height).toBeGreaterThan(400);
  });

  test('사진을 보여 줄 수 없을 때도 같은 높이이고 안내가 잘리지 않는다', async ({ page }) => {
    await page.goto('/live');
    await page.getByRole('button', { name: /2호기 · 장포 조제/ }).click();
    await setDevCheckbox(page, '2호기 장비 마스킹 실패', true);
    const blocked = page.locator('section[aria-labelledby="latest-capture-title"]').getByTestId('masking-blocked');
    await expect(blocked).toBeVisible();
    expect((await blocked.boundingBox())!.height).toBe(220);
    expect(await blocked.evaluate(element => element.scrollHeight <= element.clientHeight)).toBe(true);
  });

  test('좁은 칸에서도 확인 버튼이 잘리지 않고 누르기 충분한 크기', async ({ page }) => {
    await page.goto('/live');
    const list = await box(page, 'section[aria-labelledby="unconfirmed-title"]');
    for (const link of await page.getByRole('link', { name: /약포지 확인$/ }).all()) {
      const button = (await link.boundingBox())!;
      expect(button.height).toBeGreaterThanOrEqual(44);
      expect(button.x + button.width).toBeLessThanOrEqual(list.x + list.width);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
});

test.describe('S-03 숫자 칸에서 검수 이력으로', () => {
  // 미확인은 날짜와 상관없이 세므로 이력에서 고를 수 있는 가장 긴 기간으로 연다.
  const cards = [
    ['오늘 검수한 약포지', 'summary-today', /\/history$/, '적용 조건: 오늘 · 최신순'],
    ['AI 이상 가능성', 'summary-suspected', /\/history\?ai=suspected$/, '적용 조건: 오늘 · AI 이상 가능성 · 최신순'],
    ['미확인 이상', 'summary-unconfirmed', /\/history\?period=30d&unconfirmed=1$/, '적용 조건: 최근 30일 · 미확인만 · 최신순'],
  ] as const;
  for (const [label, id, url, conditions] of cards) {
    test(`${label} 칸을 누르면 그 숫자만큼의 약포지가 나온다`, async ({ page }) => {
      await page.goto('/live');
      const count = await page.getByTestId(id).innerText();
      await page.getByRole('link', { name: new RegExp(`^${label} .*검수 이력 보기$`) }).click();
      await expect(page).toHaveURL(url);
      await expect(page.getByRole('heading', { name: `조회 결과 ${count}건` })).toBeVisible();
      await expect(page.locator('.result-summary')).toContainText(conditions);
    });
  }
});

test.describe('S-03 고른 장비 기억', () => {
  const card = (page: Page, id: string) => page.getByTestId(`device-card-${id}`);
  async function expectSecond(page: Page) {
    await expect(card(page, 'device-2')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#latest-capture-title')).toContainText('2호기');
    await expect(page.locator('#timeline-title')).toContainText('2호기');
  }

  test('다른 화면·판정 화면에 다녀오거나 새로고침해도 고른 장비 그대로', async ({ page }) => {
    await page.goto('/live');
    await expect(card(page, 'device-1')).toHaveAttribute('aria-pressed', 'true');
    await card(page, 'device-2').click();
    await expectSecond(page);

    await page.getByRole('link', { name: '검수 이력', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('검수 이력');
    await page.getByRole('link', { name: '실시간 검수', exact: true }).click();
    await expectSecond(page);

    await page.getByRole('link', { name: '1호기 #0142 약포지 확인' }).click();
    await page.getByRole('link', { name: '실시간 검수로' }).click();
    await expectSecond(page);

    await page.reload();
    await expectSecond(page);
  });

  test('같은 탭에서 다른 약사가 로그인하면 첫 장비에서 시작한다', async ({ page }) => {
    await page.goto('/live');
    await card(page, 'device-2').click();
    await expectSecond(page);
    await page.evaluate(() => sessionStorage.setItem('medilux-mock-session', JSON.stringify({ userId: 'u-choi', pharmacyId: 'ph-medi' })));
    await page.reload();
    await expect(card(page, 'device-1')).toHaveAttribute('aria-pressed', 'true');
  });

  test('기억한 장비가 없어졌으면 첫 장비를 보여 준다', async ({ page }) => {
    await page.goto('/live');
    await card(page, 'device-2').click();
    await page.evaluate(() => Object.keys(sessionStorage).filter(key => key.startsWith('medilux-live-device')).forEach(key => sessionStorage.setItem(key, 'device-gone')));
    await page.reload();
    await expect(card(page, 'device-1')).toHaveAttribute('aria-pressed', 'true');
  });
});
