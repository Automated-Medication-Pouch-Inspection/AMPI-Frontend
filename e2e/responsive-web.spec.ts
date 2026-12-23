import { chooseDecision, expect, test } from './fixtures';

test.use({ hasTouch: true });

for (const [width, height] of [[320, 680], [390, 844], [768, 1024], [1024, 768]]) {
  test(`${width}px · 주 메뉴와 미확인 목록에서 판정하고 복귀한다`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/live');
    const menu = page.getByRole('navigation', { name: '주 메뉴' });
    const checkWidth = async () => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    };

    await expect(menu).toBeInViewport({ ratio: 1 });
    await expect(page.locator('.review-row').first()).toBeInViewport();
    await expect(menu).toHaveCSS('position', 'fixed');
    await expect(menu.getByRole('link').first()).toHaveCSS('height', '52px');
    await menu.getByRole('link', { name: '장비 상태' }).tap();
    await expect(page.locator('.version-cell').first()).toBeVisible();
    await checkWidth();
    await menu.getByRole('link', { name: '검수 이력' }).tap();
    await expect(page.locator('.history-cards a').first()).toBeVisible();
    await checkWidth();
    await page.getByTestId('topbar-unconfirmed').tap();
    await expect(page.locator('#unconfirmed-title')).toBeFocused();
    await checkWidth();
    const review = page.getByRole('link', { name: '1호기 #0142 약포지 확인' });
    await expect(review).toHaveCSS('min-height', '48px');
    await review.tap();
    await expect(page.locator('#judgment-title')).toBeVisible();
    await checkWidth();
    const viewer = page.locator('.viewer-viewport');
    await expect(viewer).toHaveCSS('touch-action', 'pan-y pinch-zoom');
    await page.getByRole('button', { name: '확대', exact: true }).tap();
    await expect(viewer).toHaveCSS('touch-action', 'none');
    await page.getByRole('button', { name: '오른쪽으로 이동' }).tap();
    await expect(page.locator('.viewer-canvas')).toHaveCSS('transform', 'matrix(1.5, 0, 0, 1.5, -40, 0)');
    await page.getByRole('button', { name: '초기화', exact: true }).tap();
    await expect(page.locator('.save-row .ant-btn')).toHaveCSS('min-height', '56px');
    await chooseDecision(page, 'AI 오검출');
    await page.getByRole('button', { name: '판정 저장' }).tap();
    await expect(page.getByTestId('list-unconfirmed')).toHaveText('2');
    await checkWidth();
  });
}

test('검수 이력의 PC 표와 태블릿·모바일 카드가 동일한 항목을 표시한다', async ({ page }) => {
  await page.goto('/history');
  const results = page.getByRole('region', { name: /조회 결과/ });
  const table = results.getByRole('table');
  const cards = results.getByRole('list', { name: '검수 기록' });
  await expect(table).toBeVisible();
  await expect(cards).toHaveCount(0);

  const titles = (await table.getByRole('columnheader').allTextContents()).slice(0, -1);
  const expected = await table.locator('tbody tr.ant-table-row').evaluateAll(rows => rows.map(row =>
    Array.from(row.querySelectorAll('td')).slice(0, -1).map(cell => cell.textContent),
  ));
  expect(expected.length).toBeGreaterThan(0);
  const historyUrl = page.url();

  for (const width of [768, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(table).toHaveCount(0);
    await expect(cards.getByRole('listitem')).toHaveCount(expected.length);
    const values = await cards.locator('dl').evaluateAll(lists => lists.map(list =>
      Array.from(list.children).map(field => [field.querySelector('dt')?.textContent, field.querySelector('dd')?.textContent]),
    ));
    expect(values).toEqual(expected.map(row => titles.map((title, index) => [title, row[index]])));
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);

    await cards.getByRole('link').first().tap();
    await expect(page).toHaveURL(/\/inspections\//);
    await page.getByRole('link', { name: '검수 이력으로' }).tap();
    await expect(page).toHaveURL(historyUrl);
    await expect(cards).toBeVisible();
  }

  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(cards).toHaveCount(0);
  await expect(table.locator('tbody tr.ant-table-row')).toHaveCount(expected.length);
});
