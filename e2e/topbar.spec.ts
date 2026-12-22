import type { Page } from '@playwright/test';
import { chooseDecision, expect, test, waitLoaded } from './fixtures';

// 상단바: 미확인 배지로 목록 바로 가기.

const badge = (page: Page) => page.getByTestId('topbar-unconfirmed');
const listTitle = (page: Page) => page.locator('#unconfirmed-title');

test.describe('상단바 미확인 배지', () => {
  test('다른 화면에서 누르면 실시간 검수의 미확인 목록으로 간다', async ({ page }) => {
    await page.goto('/history');
    await waitLoaded(page);
    await expect(badge(page)).toHaveAccessibleName('미확인 3건');
    await badge(page).click();
    await expect(page).toHaveURL(/\/live$/);
    await expect(listTitle(page)).toBeFocused();
    await expect(listTitle(page)).toBeInViewport();
    await expect(page.getByTestId('list-unconfirmed')).toHaveText('3');
  });

  test('실시간 검수에서 연달아 눌러도 매번 목록으로 가고, 뒤로 가기는 한 번이면 된다', async ({ page }) => {
    await page.goto('/history');
    await waitLoaded(page);
    await page.getByRole('link', { name: '실시간 검수', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('실시간 검수');
    for (let count = 0; count < 3; count += 1) {
      await badge(page).click();
      await expect(listTitle(page)).toBeFocused();
      await expect(listTitle(page)).toBeInViewport();
      await page.evaluate(() => window.scrollTo(0, 0));
    }
    await page.goBack();
    await expect(page).toHaveURL(/\/history/);
  });

  test('키보드 Enter로도 이동한다', async ({ page }) => {
    await page.goto('/devices');
    await badge(page).focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/live$/);
    await expect(listTitle(page)).toBeFocused();
  });

  test('저장하지 않은 판정이 있으면 이동하기 전에 확인한다', async ({ page }) => {
    await page.goto('/inspections/DEMO-001');
    await chooseDecision(page, 'AI 오검출');
    await badge(page).click();
    await expect(page.getByRole('dialog')).toContainText('저장하지 않은 판정이 있습니다');
    await page.getByRole('button', { name: '계속 입력' }).click();
    await expect(page).toHaveURL(/DEMO-001$/);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await badge(page).click();
    await page.getByRole('button', { name: '저장하지 않고 이동' }).click();
    await expect(page).toHaveURL(/\/live$/);
    await expect(listTitle(page)).toBeFocused();
  });

  test('0건이어도 목록으로 가서 없다고 안내한다', async ({ page }) => {
    await page.goto('/live');
    for (let left = 3; left > 0; left -= 1) {
      await expect(badge(page)).toHaveAccessibleName(`미확인 ${left}건`);
      await page.getByRole('link', { name: /약포지 확인$/ }).first().click();
      await chooseDecision(page, 'AI 오검출');
      await page.getByRole('button', { name: '판정 저장' }).click();
      await expect(page).toHaveURL(/\/live$/);
    }
    await expect(badge(page)).toHaveAccessibleName('미확인 0건');
    await badge(page).click();
    await expect(listTitle(page)).toBeFocused();
    await expect(page.getByText('확인이 필요한 약포지가 없습니다.')).toBeInViewport();
  });
});
