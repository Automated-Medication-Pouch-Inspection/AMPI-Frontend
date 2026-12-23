import type { Page } from '@playwright/test';
import { chooseDecision, expect, OPERATOR_SESSION, test } from './fixtures';

// 한글은 띄어쓰기에서만 줄을 바꾼다. 화면에 그려진 글자의 위치를 재서, 낱말 가운데에서 줄이 바뀐 곳을 찾는다.
async function brokenWords(page: Page) {
  return page.evaluate(() => {
    const found: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent ?? '';
      if (!/[가-힣]{2}/.test(text) || node.parentElement?.closest('.sr-only, .dev-panel, script, style')) continue;
      let previousTop: number | null = null;
      for (let index = 0; index < text.length; index += 1) {
        range.setStart(node, index);
        range.setEnd(node, index + 1);
        const box = range.getBoundingClientRect();
        if (!box.width) continue;
        if (previousTop !== null && box.top - previousTop > box.height * 0.6 && /[가-힣]/.test(text[index - 1]) && /[가-힣]/.test(text[index])) {
          found.push(`${text.slice(Math.max(0, index - 10), index)}⏎${text.slice(index, index + 10)}`);
        }
        previousTop = box.top;
      }
    }
    return found;
  });
}

async function expectWholeWords(page: Page) {
  expect(await brokenWords(page)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '가로로 넘치지 않음').toBe(true);
}

test.describe('낱말 단위 줄바꿈', () => {
  for (const path of ['/live', '/history', '/inspections/DEMO-001', '/devices', '/devices/device-1', '/stats', '/accounts', '/settings/notifications', '/settings/subscription']) {
    test(`낱말 가운데에서 줄이 바뀌지 않는다: ${path}`, async ({ page }) => {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await page.waitForLoadState('networkidle');
      await expectWholeWords(page);
    });
  }

  test('판정 이탈 확인 창', async ({ page }) => {
    await page.goto('/inspections/DEMO-001');
    await chooseDecision(page, 'AI 오검출');
    await page.getByRole('link', { name: '통계', exact: true }).click();
    await expect(page.getByRole('dialog')).toContainText('미확인으로 남습니다.');
    await expectWholeWords(page);
  });

  test('계정 초대 창', async ({ page }) => {
    await page.goto('/accounts');
    await page.getByRole('button', { name: '계정 초대' }).first().click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expectWholeWords(page);
  });

  test('띄어쓰기 없이 긴 메모는 칸을 넘치지 않는다', async ({ page }) => {
    await page.goto('/inspections/DEMO-001');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.evaluate(() => {
      const note = document.createElement('p');
      note.id = 'long-note';
      note.style.width = '200px';
      note.textContent = '띄어쓰기없이길게적은메모'.repeat(10);
      document.querySelector('#main-content')!.append(note);
    });
    expect(await page.locator('#long-note').evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
  });

  test.describe('로그인 전', () => {
    test.use({ signedIn: false });
    for (const path of ['/login', '/password-reset', '/password-reset/new', '/invite']) {
      test(path, async ({ page }) => {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await expectWholeWords(page);
      });
    }
  });

  test.describe('운영자 콘솔', () => {
    test.use({ session: OPERATOR_SESSION });
    test('/admin', async ({ page }) => {
      await page.goto('/admin');
      await expect(page.getByTestId('admin-status')).toContainText('기준');
      await expectWholeWords(page);
    });
  });
});
