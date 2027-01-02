import { expect, test as base, type Page } from '@playwright/test';

// 모든 테스트에서 콘솔 오류·페이지 오류가 없는지 확인한다. antd의 React 19 호환 경고는 제외한다.
const ignoredConsole = ['antd: compatible', 'favicon'];

/**
 * 4-2단계부터 업무 화면은 로그인이 필요하다. 기본으로 김약사·메디약국 세션을 가상 서버에 미리 넣는다.
 * 가상 서버는 httpOnly 쿠키 대신 sessionStorage에 사용자 ID·약국 ID만 둔다(src/mocks/mockAuth.ts).
 * 처음 한 번만 넣으므로, 테스트 안에서 로그아웃·세션 만료 후 새로고침하면 로그아웃 상태가 유지된다.
 * 로그인 화면을 시험할 때는 test.use({ signedIn: false }).
 */
export interface SeededSession { userId: string; pharmacyId: string | null }
export const SEEDED_SESSION: SeededSession = { userId: 'u-kim', pharmacyId: 'ph-medi' };
/** 운영자 세션(S-13). test.use({ session: OPERATOR_SESSION })로 쓴다. */
export const OPERATOR_SESSION: SeededSession = { userId: 'u-oper', pharmacyId: null };

export const test = base.extend<{ allowedConsole: string[]; consoleErrors: string[]; signedIn: boolean; session: SeededSession; seedSession: void }>({
  signedIn: [true, { option: true }],
  session: [SEEDED_SESSION, { option: true }],
  seedSession: [async ({ page, signedIn, session }, use) => {
    if (signedIn) {
      await page.addInitScript(seeded => {
        try {
          if (sessionStorage.getItem('medilux-e2e-seeded')) return;
          sessionStorage.setItem('medilux-e2e-seeded', '1');
          sessionStorage.setItem('medilux-mock-session', JSON.stringify(seeded));
        } catch {
          // about:blank 등 저장소를 쓸 수 없는 문서
        }
      }, session);
    }
    await use();
  }, { auto: true }],
  /** 이 테스트에서 일부러 일으키는 콘솔 오류(일부 글자). 예: 서버 오류 응답을 시험할 때 브라우저가 남기는 기록. */
  allowedConsole: [[], { option: true }],
  consoleErrors: [async ({ page, allowedConsole }, use) => {
    const errors: string[] = [];
    page.on('console', message => {
      if (message.type() === 'error' && ![...ignoredConsole, ...allowedConsole].some(text => message.text().includes(text))) errors.push(message.text());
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

/** 상단의 AMPI. 누르면 처음 화면(약사는 실시간 검수, 운영자는 콘솔, 로그인 전에는 로그인)으로 간다. */
export const brandLink = (page: Page) => page.getByRole('link', { name: 'AMPI 처음 화면으로' });

/** 로그인한 뒤 뒤로 가기로 로그인 화면에 나왔을 때의 안내. 잠시 로그인을 남겨 두고, 시간이 지나면 로그아웃한다. */
export const stillSignedIn = (page: Page) => page.getByTestId('still-signed-in');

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

/**
 * 약포지 판정(S-04) 폼에서 판정을 고른다. 폼 안에서만 찾으므로 판정 화면이 뜰 때까지 기다린다.
 * 실시간 검수 표에도 같은 문구의 태그가 있어, 화면 전체에서 찾으면 전환 전에 다른 행을 누를 수 있다.
 */
export async function chooseDecision(page: Page, label: 'AI 오검출' | '실제 오류') {
  await page.getByRole('form', { name: /^약사 판정/ }).getByText(label, { exact: true }).click();
}

/** 사용자 메뉴를 열고 열림 애니메이션이 끝날 때까지 기다린다. antd는 애니메이션 중에 누른 항목을 무시한다. */
export async function openUserMenu(page: Page) {
  await page.getByTestId('user-menu').click();
  await expect(page.getByTestId('user-menu-info')).toBeVisible();
  await expect(page.locator('.user-menu .ant-dropdown')).not.toHaveClass(/ant-slide-/);
}

/**
 * 주소가 path로 시작하는 곳으로 바뀐 바로 다음 순간에 페이지 안에서 action을 한 번 실행한다.
 * 화면이 주소보다 늦게 그려지면 이 순간에 누른 것이 이전 화면 기준으로 처리된다. 그 틈이 드러나게 브라우저를 4배 느리게 한다.
 * 돌려주는 함수는 action이 실제로 실행됐는지 확인한다.
 */
export async function rightAfterNavigation(page: Page, path: string, action: () => void) {
  await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.evaluate(([start, code]) => {
    const push = history.pushState;
    history.pushState = function (...args) {
      push.apply(this, args);
      if (!`${location.pathname}${location.search}`.startsWith(start)) return;
      history.pushState = push;
      setTimeout(() => { document.documentElement.dataset.acted = 'true'; new Function(code)(); });
    };
  }, [path, `(${action})()`]);
  return () => expect(page.locator('html')).toHaveAttribute('data-acted', 'true');
}
