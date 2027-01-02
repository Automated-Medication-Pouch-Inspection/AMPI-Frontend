import type { Page } from '@playwright/test';
import { brandLink, chooseDecision, expect, test, waitLoaded } from './fixtures';

// 상단바: AMPI로 처음 화면 가기, 미확인 배지로 목록 바로 가기, 알림음 켜짐·꺼짐 색 구분.

const badge = (page: Page) => page.getByTestId('topbar-unconfirmed');
const listTitle = (page: Page) => page.locator('#unconfirmed-title');
const screenTitle = (page: Page) => page.getByRole('heading', { level: 1 });
const soundToggle = (page: Page) => page.getByRole('banner').getByRole('switch', { name: '알림음' });

test.describe('상단바 AMPI', () => {
  test('누르면 실시간 검수로 가고, 뒤로 가면 보던 조건 그대로다', async ({ page }) => {
    await page.goto('/history?period=7d&page=2');
    await waitLoaded(page);
    await brandLink(page).click();
    await expect(page).toHaveURL(/\/live$/);
    await expect(screenTitle(page)).toHaveText('실시간 검수');
    await expect(screenTitle(page)).toBeFocused();
    await page.goBack();
    await expect(page).toHaveURL(/\/history\?period=7d&page=2$/);
  });

  test('이미 실시간 검수면 연달아 눌러도 그대로 있고, 뒤로 가기는 한 번이면 된다', async ({ page }) => {
    await page.goto('/history');
    await waitLoaded(page);
    await badge(page).click();
    await expect(listTitle(page)).toBeFocused();
    await brandLink(page).click();
    await brandLink(page).click();
    await expect(page).toHaveURL(/\/live$/);
    // 배지로 들어온 화면이라도 미확인 목록으로 다시 옮기지 않는다.
    await expect(brandLink(page)).toBeFocused();
    await page.goBack();
    await expect(page).toHaveURL(/\/history$/);
  });

  test('저장하지 않은 판정이 있으면 이동하기 전에 확인한다', async ({ page }) => {
    await page.goto('/inspections/DEMO-001');
    await chooseDecision(page, 'AI 오검출');
    await brandLink(page).click();
    await expect(page.getByRole('dialog')).toContainText('저장하지 않은 판정이 있습니다');
    await page.getByRole('button', { name: '계속 입력' }).click();
    await expect(page).toHaveURL(/DEMO-001$/);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await brandLink(page).click();
    await page.getByRole('button', { name: '저장하지 않고 이동' }).click();
    await expect(page).toHaveURL(/\/live$/);
    await expect(screenTitle(page)).toBeFocused();
  });

  test('키보드로는 "본문으로 이동" 다음에 오고 Enter로 이동한다', async ({ page }) => {
    await page.goto('/devices');
    await page.getByRole('link', { name: '본문으로 이동' }).focus();
    await page.keyboard.press('Tab');
    await expect(brandLink(page)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/live$/);
  });

  for (const [width, height] of [[1440, 900], [768, 1024], [390, 844]]) {
    test(`글자 모양은 그대로 두고 누르는 높이는 44px 이상이다(${width}px)`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.goto('/live');
      await expect(brandLink(page)).toHaveCSS('text-decoration-line', 'none');
      expect((await brandLink(page).boundingBox())!.height).toBeGreaterThanOrEqual(44);
    });
  }
});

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

test.describe('상단바 알림음 버튼', () => {
  /** 글자·배경 색과 WCAG 대비. 두 색 모두 불투명한 rgb라고 본다. */
  async function look(page: Page) {
    return soundToggle(page).evaluate(element => {
      const style = getComputedStyle(element);
      const luminance = (color: string) => {
        const [r, g, b] = color.match(/[\d.]+/g)!.slice(0, 3).map(Number).map(value => {
          const s = value / 255;
          return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const [low, high] = [luminance(style.color), luminance(style.backgroundColor)].sort((a, b) => a - b);
      return { color: style.color, background: style.backgroundColor, line: style.textDecorationLine, contrast: (high + 0.05) / (low + 0.05) };
    });
  }

  test('켜짐·꺼짐을 취소선 없이 배경·글자 색과 문구로 구분하고, 마우스를 올려도 섞이지 않는다', async ({ page }) => {
    await page.goto('/live');
    const toggle = soundToggle(page);
    await expect(toggle).toHaveAttribute('aria-checked', 'true');
    await expect(toggle).toHaveText('알림음 켜짐');
    const on = await look(page);
    await toggle.hover();
    const onHover = await look(page);

    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-checked', 'false');
    await expect(toggle).toHaveText('알림음 꺼짐');
    const offHover = await look(page);
    await page.mouse.move(0, 600);
    const off = await look(page);

    for (const state of [on, onHover, off, offHover]) {
      expect(state.line).toBe('none');
      expect(state.contrast).toBeGreaterThanOrEqual(4.5);
    }
    for (const [a, b] of [[on, off], [onHover, offHover]]) {
      expect(a.background).not.toBe(b.background);
      expect(a.color).not.toBe(b.color);
    }
  });
});
