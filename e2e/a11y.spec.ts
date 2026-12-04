import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, pick, setDevCheckbox, test, waitLoaded } from './fixtures';

// axe-core 자동 접근성 검사(WCAG 2.2 AA + best-practice).
// 아래 알려진 항목만 통과시킨다. 새로 생긴 위반은 실패로 본다.
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];

/** 규칙 → 허용 대상(선택자·HTML 일부). 이유를 함께 적는다. */
const KNOWN: Record<string, { match: string; reason: string }[]> = {
  'color-contrast': [
    { match: 'ant-tag', reason: 'AI 결과·판정 태그 대비 부족(1단계부터). 디자인 토큰 정할 때 수정' },
    { match: 'ant-select-disabled', reason: '비활성 컨트롤은 WCAG 대비 기준 예외' },
    { match: 'ant-select-selection-item', reason: '드롭다운이 열린 동안 antd가 선택값을 흐리게 그림' },
  ],
  'aria-allowed-attr': [{ match: 'ant-select-item-option', reason: 'antd Select 옵션 내부 마크업' }],
  region: [
    { match: 'ant-select-item', reason: 'antd 드롭다운이 body 끝(랜드마크 밖)에 그려짐' },
    { match: 'role="listbox"', reason: 'antd 드롭다운 접근성용 목록' },
  ],
};

async function expectNoNewViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  const unexpected = violations.flatMap(violation => violation.nodes
    .filter(node => {
      const text = `${node.target.join(' ')} ${node.html}`;
      return !(KNOWN[violation.id] ?? []).some(known => text.includes(known.match));
    })
    .map(node => `[${violation.impact}] ${violation.id}: ${node.target.join(' ')} | ${node.html.slice(0, 120)}`));
  expect(unexpected, '알려지지 않은 접근성 위반').toEqual([]);
}

const states: [string, string][] = [
  ['기본 조회', '/history'],
  ['7일·1호기 2쪽', '/history?period=7d&device=device-1&page=2'],
  ['빈 결과', '/history?period=today&device=device-2&ai=unreadable&decision=actual-error'],
  ['미확인만 보기(판정 비활성)', '/history?unconfirmed=1&decision=false-positive'],
];

test.describe('접근성(axe)', () => {
  for (const [name, url] of states) {
    test(name, async ({ page }) => {
      await page.goto(url);
      await waitLoaded(page);
      await expectNoNewViolations(page);
    });
  }

  test('기간 드롭다운 열림', async ({ page }) => {
    await page.goto('/history?period=7d');
    await waitLoaded(page);
    await page.locator('.ant-select').filter({ has: page.locator('#filter-period') }).click();
    await expect(page.locator('.ant-select-dropdown:visible')).toBeVisible();
    await expectNoNewViolations(page);
  });

  test('조회 실패 알림', async ({ page }) => {
    await page.goto('/history?period=7d');
    await waitLoaded(page);
    await setDevCheckbox(page, '이력 조회를 서버 오류로 실패시키기', true);
    await pick(page, 'filter-period', '최근 30일');
    await page.getByRole('button', { name: '조회', exact: true }).click();
    await expect(page.locator('.history-error')).toBeVisible();
    await expectNoNewViolations(page);
  });

  test('이력에서 들어간 상세', async ({ page }) => {
    await page.goto('/history?period=7d');
    await waitLoaded(page);
    await page.locator('a.table-link').first().click();
    await page.waitForURL(/\/inspections\//);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expectNoNewViolations(page);
  });
});
