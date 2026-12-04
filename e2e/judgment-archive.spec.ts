import { expect, pagination, setDevCheckbox, test, waitLoaded } from './fixtures';

// 검수 이력에서 연 지난 기록 상세(S-04 화면 재사용).
const DEVICE2_MASKING_FAILED = '2호기 장비 마스킹 실패';

test.describe('지난 기록 상세', () => {
  test('그날 첫 약포지: 직전 약포지가 전날로 넘어가지 않음', async ({ page }) => {
    await page.goto('/history?period=yesterday&device=device-2');
    await waitLoaded(page);
    await pagination(page).getByRole('button', { name: /^\d+ 쪽$/ }).last().click();
    await waitLoaded(page);
    await page.locator('a.table-link').last().click(); // 최신순이라 마지막 쪽 마지막 행이 그날 첫 기록
    await page.waitForURL(/\/inspections\//);
    await expect(page.getByLabel('직전·직후 약포지')).toContainText('직전 약포지가 없습니다.');
  });

  test('장비 마스킹 실패를 켜도 지난 기록 이미지는 표시', async ({ page }) => {
    await page.goto('/history?period=yesterday&device=device-2');
    await waitLoaded(page);
    await page.locator('a.table-link').first().click();
    await page.waitForURL(/\/inspections\//);
    await setDevCheckbox(page, DEVICE2_MASKING_FAILED, true);
    await expect(page.getByTestId('masking-blocked')).toHaveCount(0);
    await expect(page.locator('img.capture-image').first()).toBeVisible();
  });

  test('오늘 기록은 장비 마스킹 실패 시 차단', async ({ page }) => {
    await page.goto('/history?device=device-2');
    await waitLoaded(page);
    await setDevCheckbox(page, DEVICE2_MASKING_FAILED, true);
    await page.locator('a.table-link').first().click();
    await page.waitForURL(/\/inspections\//);
    await expect(page.getByTestId('masking-blocked').first()).toBeVisible();
  });
});
