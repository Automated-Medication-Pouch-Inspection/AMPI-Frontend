import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { chooseDecision, expect, OPERATOR_SESSION, openDevPanel, openUserMenu, pick, setDevCheckbox, test, waitLoaded } from './fixtures';

// axe-core 자동 접근성 검사(WCAG 2.2 AA + best-practice).
// 아래 알려진 항목만 통과시킨다. 새로 생긴 위반은 실패로 본다.
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];

/** 규칙 → 허용 대상(선택자·HTML 일부). 이유를 함께 적는다. */
const KNOWN: Record<string, { match: string; reason: string }[]> = {
  'color-contrast': [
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
  // 모달이 나타나는 애니메이션 중에는 색이 흐려 대비를 잘못 잰다. 애니메이션이 끝난 뒤 검사한다.
  await expect(page.locator('[class*="-zoom-appear"], [class*="-zoom-enter"], [class*="-fade-appear"], [class*="-fade-enter"], [class*="-zoom-leave"], [class*="-fade-leave"]')).toHaveCount(0);
  // 버튼이 비활성에서 활성으로 바뀌는 0.2초 동안에도 색이 흐리다. 색 전환이 끝나기를 기다린다.
  await page.waitForFunction(() => !document.getAnimations().some(item => item instanceof CSSTransition && item.playState === 'running'));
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

  // 3단계: 장비·장애 상태와 이상 알림
  test('실시간 검수 기본', async ({ page }) => {
    await page.goto('/live');
    await expect(page.getByTestId('device-card-device-1')).toBeVisible();
    await expectNoNewViolations(page);
  });

  test('장비 중단·복구 안내와 구성 요소 상태', async ({ page }) => {
    await page.goto('/live');
    await openDevPanel(page);
    await page.getByLabel('1호기 카메라', { exact: true }).selectOption({ label: '주의' });
    await page.getByLabel('2호기 서버 통신', { exact: true }).selectOption({ label: '끊김' });
    await page.getByLabel('1호기 Edge PC', { exact: true }).selectOption({ label: '끊김' });
    await expect(page.getByTestId('device-outage-device-1')).toBeVisible();
    await page.getByLabel('1호기 Edge PC', { exact: true }).selectOption({ label: '정상' });
    await expect(page.getByTestId('device-recovered-device-1')).toBeVisible();
    await page.getByTestId('device-card-device-2').click();
    await expect(page.getByTestId('capture-status')).toContainText('검수 중단');
    await expectNoNewViolations(page);
  });

  test('이상 알림 한 건(썸네일)', async ({ page }) => {
    await page.goto('/live');
    await openDevPanel(page);
    await page.getByRole('button', { name: '1호기 촬영: 이상 가능성' }).click();
    await expect(page.getByTestId('alert-popup')).toBeVisible();
    await expectNoNewViolations(page);
  });

  test('이상 알림 여러 건·알림음 꺼짐', async ({ page }) => {
    await page.goto('/live');
    await page.getByRole('switch', { name: '알림음' }).click();
    await openDevPanel(page);
    await page.getByRole('button', { name: '이상 3건 연속 촬영' }).click();
    await expect(page.getByTestId('alert-popup')).toContainText('3건');
    await expectNoNewViolations(page);
  });

  // 서버 연결 2단계: 기준을 배우는 중·기준 미확정
  test('기준을 배우는 중·기준 미확정(실시간 검수, 판정 화면)', async ({ page }) => {
    await page.goto('/live');
    await openDevPanel(page);
    await page.getByRole('button', { name: '1호기 새 검수: 기준 배우기 시작' }).click();
    await page.getByRole('button', { name: '1호기 촬영: 개수 일치' }).click();
    const tile = page.locator('.timeline li').filter({ hasText: '#0145' });
    await expect(tile).toContainText('기준을 배우는 중');
    await expectNoNewViolations(page);
    await tile.getByRole('link').click();
    await expect(page.getByRole('note')).toBeVisible();
    await expectNoNewViolations(page);
    await openDevPanel(page);
    await page.getByRole('button', { name: '1호기 기준 없이 검수 끝남' }).click();
    await expect(page.getByTestId('alert-popup')).toContainText('기준 미확정');
    await expectNoNewViolations(page);
  });

  // 4-1단계: 재판정·동시 판정 충돌
  test('재판정 확인 창(다른 약사 판정)', async ({ page }) => {
    await page.goto('/inspections/DEMO-008');
    await page.getByRole('button', { name: '판정 변경' }).click();
    await expect(page.getByRole('dialog')).toContainText('다른 약사의 판정을 변경할까요?');
    await expectNoNewViolations(page);
  });

  test('재판정 폼과 판정 기록', async ({ page }) => {
    await page.goto('/live');
    await setDevCheckbox(page, '다음 저장 직전에 박약사가 먼저 판정(동시 저장)', true);
    await page.getByRole('link', { name: '1호기 #0142 약포지 확인' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('1호기 · #0142 약포지 판정');
    await chooseDecision(page, 'AI 오검출');
    await page.getByRole('button', { name: '판정 저장' }).click();
    await page.getByRole('dialog').getByRole('button', { name: '저장된 판정 유지' }).click();
    await expect(page.getByRole('dialog')).toBeHidden();
    await page.locator('#main-content').getByRole('button', { name: '판정 변경' }).click();
    await page.getByRole('dialog').getByRole('button', { name: '판정 변경' }).click();
    await expect(page.getByRole('form', { name: '약사 판정 변경' })).toBeVisible();
    await expectNoNewViolations(page);
  });

  test('동시 판정 충돌 창', async ({ page }) => {
    await page.goto('/live');
    await setDevCheckbox(page, '다음 저장 직전에 박약사가 먼저 판정(동시 저장)', true);
    await page.getByRole('link', { name: '1호기 #0142 약포지 확인' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('1호기 · #0142 약포지 판정');
    await chooseDecision(page, 'AI 오검출');
    await page.getByRole('button', { name: '판정 저장' }).click();
    await expect(page.getByRole('dialog', { name: '다른 약사가 먼저 판정했습니다' })).toBeVisible();
    await expectNoNewViolations(page);
  });

  test('입력 중 다른 약사 판정 안내', async ({ page }) => {
    await page.goto('/live');
    await page.getByRole('link', { name: '2호기 #0126 약포지 확인' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('2호기 · #0126 약포지 판정');
    await page.getByLabel('메모').fill('확인 중');
    await openDevPanel(page);
    await page.getByRole('button', { name: '열린 약포지를 박약사가 판정(실시간)' }).click();
    await expect(page.locator('.notice-inline.warning')).toBeVisible();
    await expectNoNewViolations(page);
  });

  // 4-2단계: 인증·약국 선택
  test.describe('로그인 전', () => {
    test.use({ signedIn: false });

    test('로그인 기본', async ({ page }) => {
      await page.goto('/login');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('로그인');
      await expectNoNewViolations(page);
    });

    test('로그인 입력 오류·실패 문구', async ({ page }) => {
      await page.goto('/login');
      await page.getByRole('button', { name: '로그인', exact: true }).click();
      await expect(page.locator('#login-email-error')).toBeVisible();
      await expectNoNewViolations(page);
      await page.getByLabel('이메일').fill('kim@medilux.test');
      await page.getByLabel('비밀번호', { exact: true }).fill('wrong-pass1');
      await page.getByRole('button', { name: '로그인', exact: true }).click();
      await expect(page.getByTestId('login-error')).toBeVisible();
      await expectNoNewViolations(page);
    });

    test('비밀번호 재설정 메일 보냄', async ({ page }) => {
      await page.goto('/password-reset');
      await page.getByLabel('이메일').fill('choi@medilux.test');
      await page.getByRole('button', { name: '재설정 메일 받기' }).click();
      await expect(page.getByTestId('reset-sent')).toBeVisible();
      await expectNoNewViolations(page);
    });

    test('새 비밀번호 입력 오류', async ({ page }) => {
      await page.goto('/password-reset');
      await page.getByLabel('이메일').fill('choi@medilux.test');
      await page.getByRole('button', { name: '재설정 메일 받기' }).click();
      await openDevPanel(page);
      await page.getByTestId('dev-mail').getByRole('link', { name: '재설정 링크 열기' }).click();
      await page.getByRole('button', { name: '비밀번호 바꾸기' }).click();
      await expect(page.locator('#new-password-error')).toBeVisible();
      await expectNoNewViolations(page);
    });

    test('만료된 재설정 링크', async ({ page }) => {
      await page.goto('/password-reset/new?token=bad-token');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('링크가 만료됐거나 이미 사용됐습니다');
      await expectNoNewViolations(page);
    });

    test('약국 선택', async ({ page }) => {
      await page.goto('/login');
      await page.getByLabel('이메일').fill('kim@medilux.test');
      await page.getByLabel('비밀번호', { exact: true }).fill('medilux123');
      await page.getByRole('button', { name: '로그인', exact: true }).click();
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('약국 선택');
      await expectNoNewViolations(page);
    });
  });

  test('사용자 메뉴 열림', async ({ page }) => {
    await page.goto('/live');
    await openUserMenu(page);
    await expect(page.getByTestId('user-menu-info')).toBeVisible();
    await expectNoNewViolations(page);
  });

  test('자동 로그아웃 경고(미저장 판정)', async ({ page }) => {
    await page.goto('/live');
    await openDevPanel(page);
    const warning = page.getByLabel('자동 로그아웃 경고 시간(초)');
    await warning.fill('20');
    await warning.press('Tab');
    const timeout = page.getByLabel('자동 로그아웃 시간(초)');
    await timeout.fill('21');
    await timeout.press('Tab');
    await page.getByRole('link', { name: '1호기 #0142 약포지 확인' }).click();
    await page.getByLabel('메모').fill('확인 중');
    await expect(page.getByTestId('idle-unsaved')).toBeVisible({ timeout: 5000 });
    await expectNoNewViolations(page);
  });

  // 4-3단계: 계정 관리(S-09)
  async function openAccounts(page: Page) {
    await page.goto('/live');
    await openUserMenu(page);
    await page.getByRole('menuitem', { name: '계정 관리' }).click();
    await expect(page.locator('.accounts-table')).toBeVisible();
  }

  test('계정 목록', async ({ page }) => {
    await openAccounts(page);
    await expectNoNewViolations(page);
  });

  test('계정 초대 창(입력 오류)', async ({ page }) => {
    await openAccounts(page);
    await page.getByRole('button', { name: '계정 초대' }).click();
    await page.getByRole('dialog').getByRole('button', { name: '초대 보내기' }).click();
    await expect(page.locator('#invite-email-error')).toBeVisible();
    await expectNoNewViolations(page);
  });

  test('비활성화 확인 창', async ({ page }) => {
    await openAccounts(page);
    await page.getByRole('button', { name: '최약사 비활성화' }).click();
    await expect(page.getByRole('dialog')).toContainText('계정을 비활성화할까요?');
    await expectNoNewViolations(page);
  });

  test('계정 요청 거부 안내(마지막 관리약사)·결과 안내', async ({ page }) => {
    await openAccounts(page);
    await page.getByRole('button', { name: '김약사 약사로 변경' }).click();
    await page.getByRole('dialog').getByRole('button', { name: '약사로 바꾸기' }).click();
    await expect(page.getByTestId('accounts-error')).toBeVisible();
    await expectNoNewViolations(page);
    await page.getByRole('button', { name: '이약사 다시 활성화' }).click();
    await expect(page.getByTestId('accounts-message')).toContainText('다시 활성화했습니다');
    await expectNoNewViolations(page);
  });

  test('계정 목록 불러오기 실패', async ({ page }) => {
    await page.goto('/live');
    await setDevCheckbox(page, '계정 요청을 서버 오류로 실패시키기', true);
    await openUserMenu(page);
    await page.getByRole('menuitem', { name: '계정 관리' }).click();
    await expect(page.getByText('계정 목록을 불러오지 못했습니다')).toBeVisible();
    await expectNoNewViolations(page);
  });

  test('초대 수락(입력 오류)', async ({ page }) => {
    await openAccounts(page);
    await page.getByRole('button', { name: '계정 초대' }).click();
    await page.getByRole('dialog').getByLabel('이메일').fill('jung@medilux.test');
    await page.getByRole('dialog').getByRole('button', { name: '초대 보내기' }).click();
    await expect(page.getByRole('dialog')).toBeHidden();
    await openDevPanel(page);
    await page.getByTestId('dev-mail').getByRole('link', { name: '초대 링크 열기' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('초대 수락');
    await page.getByRole('button', { name: '계정 만들기' }).click();
    await expect(page.locator('#invite-name-error')).toBeVisible();
    await expectNoNewViolations(page);
  });

  test('만료된 초대 링크', async ({ page }) => {
    await page.goto('/invite?token=bad-token');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('초대 링크가 만료됐거나 이미 사용됐습니다');
    await expectNoNewViolations(page);
  });

  test.describe('약사', () => {
    test.use({ signedIn: false });

    test('계정 관리 권한 없음(403)', async ({ page }) => {
      await page.goto('/login');
      await page.getByLabel('이메일').fill('choi@medilux.test');
      await page.getByLabel('비밀번호', { exact: true }).fill('medilux123');
      await page.getByRole('button', { name: '로그인', exact: true }).click();
      await expect(page).toHaveURL(/\/live$/);
      await page.evaluate(() => { history.pushState({}, '', '/accounts'); dispatchEvent(new PopStateEvent('popstate')); });
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('관리약사만 계정을 관리할 수 있습니다');
      await expectNoNewViolations(page);
    });

    test('구독 권한 없음(403)', async ({ page }) => {
      await page.goto('/login');
      await page.getByLabel('이메일').fill('choi@medilux.test');
      await page.getByLabel('비밀번호', { exact: true }).fill('medilux123');
      await page.getByRole('button', { name: '로그인', exact: true }).click();
      await expect(page).toHaveURL(/\/live$/);
      await page.evaluate(() => { history.pushState({}, '', '/settings/subscription'); dispatchEvent(new PopStateEvent('popstate')); });
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('관리약사만 구독 정보를 볼 수 있습니다');
      await expectNoNewViolations(page);
    });
  });

  // 4-4단계: 장비 상태(S-06)
  test('장비 목록', async ({ page }) => {
    await page.goto('/devices');
    await expect(page.getByTestId('device-last-device-1')).toBeVisible();
    await expect(page.locator('.devices-table')).toContainText('소프트웨어');
    await expectNoNewViolations(page);
  });

  test('장비 목록: 검수 중단·마스킹 경고', async ({ page }) => {
    await page.goto('/devices');
    await openDevPanel(page);
    await page.getByLabel('2호기 서버 통신', { exact: true }).selectOption({ label: '끊김' });
    await setDevCheckbox(page, '1호기 마스킹 실패', true);
    await expect(page.getByTestId('masking-alert')).toBeVisible();
    await expect(page.getByTestId('device-status-device-2')).toContainText('검수 중단');
    await expectNoNewViolations(page);
  });

  test('장비 상세(검수 중단)', async ({ page }) => {
    await page.goto('/devices/device-2');
    await expect(page.getByTestId('version-list')).toContainText('1.4.2');
    await openDevPanel(page);
    await page.getByLabel('2호기 카메라', { exact: true }).selectOption({ label: '끊김' });
    await expect(page.getByTestId('device-availability')).toContainText('이 장비는 검수할 수 없습니다');
    await expectNoNewViolations(page);
  });

  test('장비 정보 불러오기 실패', async ({ page }) => {
    await page.goto('/live');
    await setDevCheckbox(page, '장비 정보 요청을 서버 오류로 실패시키기', true);
    await page.evaluate(() => { history.pushState({}, '', '/devices/device-1'); dispatchEvent(new PopStateEvent('popstate')); });
    await expect(page.getByTestId('device-info-error')).toBeVisible();
    await expectNoNewViolations(page);
  });

  test('없는 장비', async ({ page }) => {
    await page.goto('/devices/device-9');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('장비를 찾을 수 없습니다');
    await expectNoNewViolations(page);
  });

  for (const { name, path, title, tab, back } of [
    { name: '없는 주소', path: '/none', title: '화면을 찾을 수 없습니다', tab: '화면을 찾을 수 없음', back: '실시간 검수로' },
    { name: '없는 약포지', path: '/inspections/NOPE-999', title: '검수 건을 찾을 수 없습니다', tab: '검수 건을 찾을 수 없음', back: '실시간 검수로' },
  ]) {
    test(`${name}: 제목·탭 이름·돌아가기 버튼이 다른 안내 화면과 같다`, async ({ page }) => {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
      await expect(page).toHaveTitle(`${tab} | AMPI`);
      await expect(page.locator('#main-content').getByRole('link', { name: back })).toHaveClass(/primary/);
      await expectNoNewViolations(page);
    });
  }

  test('약포지 판정에서 없는 약포지로 옮기면 안내 제목에서 시작한다', async ({ page }) => {
    await page.goto('/inspections/DEMO-001');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('#0142');
    await page.evaluate(() => { history.pushState({}, '', '/inspections/NOPE-999'); dispatchEvent(new PopStateEvent('popstate')); });
    await expect(page.getByRole('heading', { level: 1, name: '검수 건을 찾을 수 없습니다' })).toBeFocused();
  });

  // 5-1단계: 설정(S-10·S-12)
  test('알림 및 개인정보 기본', async ({ page }) => {
    await page.goto('/settings/notifications');
    await expect(page.getByTestId('retention-value')).toHaveText('정책 확정 후 제공');
    await expectNoNewViolations(page);
  });

  test('알림 및 개인정보: 알림 모두 끔·마스킹 미작동·보관 기간 실패', async ({ page }) => {
    await page.goto('/live');
    await setDevCheckbox(page, '보관 기간 요청을 서버 오류로 실패시키기', true);
    await setDevCheckbox(page, '1호기 마스킹 실패', true);
    await page.evaluate(() => { history.pushState({}, '', '/settings/notifications'); dispatchEvent(new PopStateEvent('popstate')); });
    await page.getByRole('switch', { name: '팝업 알림' }).click();
    await page.locator('#main-content').getByRole('switch', { name: '알림음' }).click();
    await expect(page.getByTestId('topbar-popup-off')).toBeVisible();
    await expect(page.getByTestId('retention-error')).toBeVisible();
    await expect(page.getByTestId('masking-summary')).toHaveText('1대 확인 필요');
    await expect(page.locator('.ant-switch-loading, .ant-wave')).toHaveCount(0);
    await expectNoNewViolations(page);
  });

  test('구독 및 라이선스 기본', async ({ page }) => {
    await page.goto('/settings/subscription');
    await expect(page.getByTestId('subscription-list')).toBeVisible();
    await expectNoNewViolations(page);
  });

  test('구독 및 라이선스: 만료', async ({ page }) => {
    await page.goto('/live');
    await openDevPanel(page);
    await page.getByLabel('라이선스 만료일').selectOption({ label: '1일 지남' });
    await page.evaluate(() => { history.pushState({}, '', '/settings/subscription'); dispatchEvent(new PopStateEvent('popstate')); });
    await expect(page.getByTestId('license-notice')).toBeVisible();
    await expectNoNewViolations(page);
  });

  test('구독 정보 불러오기 실패', async ({ page }) => {
    await page.goto('/live');
    await setDevCheckbox(page, '구독 요청을 서버 오류로 실패시키기', true);
    await page.evaluate(() => { history.pushState({}, '', '/settings/subscription'); dispatchEvent(new PopStateEvent('popstate')); });
    await expect(page.getByTestId('subscription-error')).toBeVisible();
    await expectNoNewViolations(page);
  });

  test('통계: 일 단위 기본', async ({ page }) => {
    await page.goto('/stats');
    await expect(page.getByTestId('stats-status')).toHaveText(/검수 \d+건$/);
    await expectNoNewViolations(page);
  });

  test('통계: 월 단위 날짜별 막대', async ({ page }) => {
    await page.goto('/stats?unit=month&date=2026-11-10');
    await expect(page.getByTestId('stats-bars').locator('li')).toHaveCount(25);
    await expectNoNewViolations(page);
  });

  test('통계: 검수 기록 없음(비율 표시 안 함·내보내기 막음)', async ({ page }) => {
    await page.goto('/stats?date=2026-10-01');
    await expect(page.getByTestId('stats-rate-notice')).toBeVisible();
    await expectNoNewViolations(page);
  });

  test('통계: 불러오기 실패', async ({ page }) => {
    await page.goto('/live');
    await setDevCheckbox(page, '통계 요청을 서버 오류로 실패시키기', true);
    await page.evaluate(() => { history.pushState({}, '', '/stats'); dispatchEvent(new PopStateEvent('popstate')); });
    await expect(page.getByTestId('stats-error')).toBeVisible();
    await expectNoNewViolations(page);
  });

  test('통계: 내보내기 실패', async ({ page }) => {
    await page.goto('/live');
    await setDevCheckbox(page, '내보내기를 서버 오류로 실패시키기', true);
    await page.evaluate(() => { history.pushState({}, '', '/stats'); dispatchEvent(new PopStateEvent('popstate')); });
    await expect(page.getByTestId('stats-status')).toHaveText(/검수 \d+건$/);
    await page.getByRole('button', { name: 'CSV 내보내기' }).click();
    await expect(page.getByTestId('stats-export-error')).toBeVisible();
    await expectNoNewViolations(page);
  });

  // 6단계: 운영자 콘솔(S-13)
  test.describe('운영자', () => {
    test.use({ session: OPERATOR_SESSION });

    test('콘솔 메인', async ({ page }) => {
      await page.goto('/admin');
      await expect(page.getByTestId('admin-result')).toHaveText('24대');
      await expectNoNewViolations(page);
    });

    test('콘솔: 조건에 맞는 장비 없음', async ({ page }) => {
      await page.goto('/admin?status=connecting');
      await expect(page.getByText('조건에 맞는 장비가 없습니다.')).toBeVisible();
      await expectNoNewViolations(page);
    });

    test('원격 점검(검수 중단)', async ({ page }) => {
      await page.goto('/admin/devices/ph-lux-2');
      await expect(page.getByTestId('admin-device-reason')).toContainText('Edge PC 끊김');
      await expectNoNewViolations(page);
    });

    test('콘솔: 새로고침 실패와 첫 불러오기 실패', async ({ page }) => {
      await page.goto('/admin');
      await expect(page.getByTestId('admin-result')).toHaveText('24대');
      await setDevCheckbox(page, '전체 약국 장비 요청을 서버 오류로 실패시키기', true);
      await page.getByRole('button', { name: '새로고침' }).click();
      await expect(page.getByTestId('admin-stale')).toBeVisible();
      await expectNoNewViolations(page);
      // 로그인 화면을 거쳐 돌아오면 콘솔을 처음부터 불러온다(시연 설정은 유지).
      await openUserMenu(page);
      await page.getByRole('menuitem', { name: '로그아웃' }).click();
      await page.getByLabel('이메일').fill('oper@medilux.test');
      await page.getByLabel('비밀번호', { exact: true }).fill('medilux123');
      await page.getByRole('button', { name: '로그인', exact: true }).click();
      await expect(page.getByTestId('admin-error')).toBeVisible();
      await expectNoNewViolations(page);
    });
  });

  test('운영자 콘솔 권한 없음(403)', async ({ page }) => {
    await page.goto('/admin');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('운영자만 운영자 콘솔을 볼 수 있습니다');
    await expectNoNewViolations(page);
  });

  test('로그인 만료 창', async ({ page }) => {
    await page.goto('/history');
    await waitLoaded(page);
    await openDevPanel(page);
    await page.getByRole('button', { name: '서버 세션 만료(다음 요청부터 401)' }).click();
    await page.getByRole('button', { name: '조회', exact: true }).click();
    await expect(page.getByRole('dialog', { name: '로그인이 만료됐습니다' })).toBeVisible();
    await expectNoNewViolations(page);
  });
});
