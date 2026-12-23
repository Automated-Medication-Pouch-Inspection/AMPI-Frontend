import { expect, test } from './fixtures';

// 같은 약포지의 시각이 화면마다 다르게 보이면 약사가 맞춰 볼 수 없다. 모든 화면은 24시간제로 쓴다.
test.describe('시각 표기', () => {
  test('같은 약포지의 촬영 시각이 실시간 검수·이력·판정 화면에서 같다', async ({ page }) => {
    await page.goto('/live');
    await expect(page.locator('.review-row').filter({ hasText: '#0142' })).toContainText('14:32:02');
    await page.goto('/history');
    await expect(page.getByRole('row').filter({ hasText: '#0142' })).toContainText('2026. 11. 25. 14:32:02');
    await page.goto('/inspections/DEMO-001');
    await expect(page.getByRole('definition').filter({ hasText: '2026. 11. 25. 14:32:02' })).toBeVisible();
  });

  for (const path of ['/live', '/history', '/inspections/DEMO-001', '/devices', '/devices/device-1', '/accounts', '/stats']) {
    test(`오전·오후 표기를 쓰지 않는다: ${path}`, async ({ page }) => {
      await page.goto(path);
      await expect(page).toHaveURL(new RegExp(`${path}$`));
      await expect(page.locator('main')).toContainText(path === '/accounts' ? /\d{1,2}월 \d{1,2}일 \d{2}:\d{2}까지/ : /\d{2}:\d{2}/);
      await expect(page.locator('main')).not.toContainText(/오전|오후/);
    });
  }
});
