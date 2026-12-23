import type { Page } from '@playwright/test';
import { chooseDecision, expect, pagination, test, waitLoaded } from './fixtures';

// 화면을 옮기면 맨 위·제목에서 시작하고, 뒤로 가면 보던 위치로 돌아간다.

const title = (page: Page) => page.getByRole('heading', { level: 1 });
const scrollY = (page: Page) => page.evaluate(() => window.scrollY);
async function scrollToBottom(page: Page) {
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect.poll(() => scrollY(page)).toBeGreaterThan(200);
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  return scrollY(page);
}

test.describe('화면 시작 위치', () => {
  test('아래쪽에서 약포지 확인을 누르면 판정 화면은 맨 위·제목에서, 뒤로 가면 보던 위치에서', async ({ page }) => {
    await page.goto('/live');
    await expect(title(page)).toHaveText('실시간 검수');
    await scrollToBottom(page);
    // 맨 아래에서는 버튼이 화면 위로 넘어가 있어 누를 때 화면이 움직인다. 버튼을 보이게 한 뒤, 누르는 순간의 위치를 잰다.
    const link = page.getByRole('link', { name: '1호기 #0142 약포지 확인' });
    await link.hover();
    const before = await scrollY(page);
    expect(before).toBeGreaterThan(200);
    await link.click();
    await expect(title(page)).toContainText('#0142');
    await expect(title(page)).toBeFocused();
    expect(await scrollY(page)).toBe(0);
    await page.goBack();
    await expect(title(page)).toHaveText('실시간 검수');
    await expect.poll(() => scrollY(page)).toBe(before);
    await expect(link).toBeInViewport();
  });

  test('판정을 저장하고 돌아오면 저장 안내가 보인다', async ({ page }) => {
    await page.goto('/live');
    await expect(title(page)).toHaveText('실시간 검수');
    await scrollToBottom(page);
    await page.getByRole('link', { name: '1호기 #0142 약포지 확인' }).click();
    await chooseDecision(page, 'AI 오검출');
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.getByRole('button', { name: '판정 저장' }).click();
    await expect(page).toHaveURL(/\/live$/);
    await expect(page.locator('.flash-notice')).toBeInViewport();
    await expect(title(page)).toBeFocused();
    expect(await scrollY(page)).toBe(0);
  });

  test('저장하지 않고 이동을 골라도 새 화면 제목에서 시작한다', async ({ page }) => {
    await page.goto('/inspections/DEMO-001');
    await chooseDecision(page, 'AI 오검출');
    await page.getByRole('link', { name: '장비 상태', exact: true }).click();
    await page.getByRole('button', { name: '저장하지 않고 이동' }).click();
    await expect(title(page)).toHaveText('장비 상태');
    await page.waitForTimeout(500); // 확인 창이 닫힌 뒤에도 포커스가 상단 탭으로 돌아가지 않는다.
    await expect(title(page)).toBeFocused();
  });

  test('검수 이력은 쪽을 넘겨도 위치가 그대로이고, 상세에서 뒤로 가면 목록을 다시 불러온 뒤 보던 위치로', async ({ page }) => {
    await page.goto('/history?period=week');
    await waitLoaded(page);
    await scrollToBottom(page);
    const next = pagination(page).getByRole('button', { name: '다음' });
    await next.click();
    await waitLoaded(page);
    await expect(next).toBeFocused();
    expect(await scrollY(page)).toBeGreaterThan(200);
    const before = await scrollToBottom(page);
    await page.locator('.ant-table-tbody tr.ant-table-row a').last().click();
    await expect(page).toHaveURL(/\/inspections\//);
    await expect(title(page)).toBeFocused();
    expect(await scrollY(page)).toBe(0);
    await page.goBack();
    await waitLoaded(page);
    await expect.poll(() => scrollY(page)).toBe(before);
  });

  test('새로고침하면 보던 위치, 주소로 새로 들어오면 맨 위', async ({ page }) => {
    await page.goto('/live');
    await expect(title(page)).toHaveText('실시간 검수');
    const before = await scrollToBottom(page);
    await page.reload();
    await expect.poll(() => scrollY(page)).toBe(before);
    await page.goto('/devices');
    await page.goto('/live');
    await expect(title(page)).toHaveText('실시간 검수');
    await page.waitForTimeout(300);
    expect(await scrollY(page)).toBe(0);
  });
});
