import { expect, test as base, type Page } from '@playwright/test';

// 모든 테스트에서 콘솔 오류·페이지 오류가 없는지 확인한다. antd의 React 19 호환 경고는 제외한다.
const ignoredConsole = ['antd: compatible', 'favicon'];

export const test = base.extend<{ consoleErrors: string[] }>({
  consoleErrors: [async ({ page }, use) => {
    const errors: string[] = [];
    page.on('console', message => {
      if (message.type() === 'error' && !ignoredConsole.some(text => message.text().includes(text))) errors.push(message.text());
    });
    page.on('pageerror', error => errors.push(String(error)));
    await use(errors);
    expect(errors, '콘솔 오류').toEqual([]);
  }, { auto: true }],
});

export { expect };

export function query(page: Page) {
  return Object.fromEntries(new URL(page.url()).searchParams);
}

export const resultHeading = (page: Page) => page.locator('#history-result-title');
export const resultRows = (page: Page) => page.locator('.ant-table-tbody tr.ant-table-row');
export const pagination = (page: Page) => page.getByRole('navigation', { name: '검수 이력 페이지' });

export async function waitLoaded(page: Page) {
  // 화면 읽기 프로그램용 상태 문구가 "조회 결과 N건"이 되면 로딩이 끝난 것이다.
  await expect(page.locator('p.sr-only[role="status"]')).toHaveText(/^조회 결과 \d+건$/, { timeout: 8000 });
  await expect(resultHeading(page)).toContainText('조회 결과');
}

/** antd Select에서 옵션 고르기. id는 Select 안 input의 id. */
export async function pick(page: Page, id: string, option: string) {
  await page.locator('.ant-select').filter({ has: page.locator(`#${id}`) }).click();
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: option }).first().click();
}

export function selectBox(page: Page, id: string) {
  return page.locator('.ant-select').filter({ has: page.locator(`#${id}`) });
}

/** 개발용 시연 설정 패널(페이지를 새로 불러오면 초기화된다). */
export async function openDevPanel(page: Page) {
  const panel = page.locator('details.dev-panel');
  if ((await panel.getAttribute('open')) === null) await page.getByText('개발용 시연 설정').click();
}

export async function setDevCheckbox(page: Page, label: string, on: boolean) {
  await openDevPanel(page);
  await page.getByLabel(label).setChecked(on);
}

export async function setHistoryDelay(page: Page, ms: number) {
  await openDevPanel(page);
  const box = page.getByLabel('이력 조회 지연(밀리초)');
  await box.fill(String(ms));
  await box.press('Tab');
}

/** 새로고침 없이 앱 안에서 주소를 바꾼다(개발용 설정을 유지하려고). */
export async function softNavigate(page: Page, url: string) {
  await page.evaluate(next => { history.pushState({}, '', next); dispatchEvent(new PopStateEvent('popstate')); }, url);
}
