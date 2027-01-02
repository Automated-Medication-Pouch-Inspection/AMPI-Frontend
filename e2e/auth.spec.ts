import type { Page } from '@playwright/test';
import { brandLink, chooseDecision, expect, openDevPanel, openUserMenu, softNavigate, stillSignedIn, test } from './fixtures';

// 4-2단계: 로그인(S-01·V1-101), 비밀번호 재설정(S-01R·V1-102), 자동 로그아웃(V1-103), 약국 선택(S-02·V1-104),
// 상단바 약국명·사용자 메뉴(V1-601·604), 401 재로그인·403 안내. 가상 인증 서버(src/mocks/mockAuth.ts) 기준.
// 시연 계정: kim@medilux.test(약국 2곳), choi@medilux.test(약국 1곳), 비밀번호 공통 medilux123(테스트 값).

const PASSWORD = 'medilux123';
const heading = (page: Page) => page.getByRole('heading', { level: 1 });

async function login(page: Page, email: string, password = PASSWORD) {
  await page.getByLabel('이메일').fill(email);
  await page.getByLabel('비밀번호', { exact: true }).fill(password);
  await page.getByRole('button', { name: '로그인', exact: true }).click();
}

async function setIdle(page: Page, timeoutSec: number, warningSec: number) {
  await openDevPanel(page);
  const warning = page.getByLabel('자동 로그아웃 경고 시간(초)');
  await warning.fill(String(warningSec));
  await warning.press('Tab');
  const timeout = page.getByLabel('자동 로그아웃 시간(초)');
  await timeout.fill(String(timeoutSec));
  await timeout.press('Tab');
}

test.describe('로그인(S-01)', () => {
  test.use({ signedIn: false });

  test('로그인하지 않으면 로그인 화면으로, 로그인하면 원래 주소로 돌아옴(약국 1곳은 바로 들어감)', async ({ page }) => {
    await page.goto('/history?period=7d&page=2');
    await expect(page).toHaveURL(/\/login$/);
    await expect(heading(page)).toHaveText('로그인');
    await expect(page.getByTestId('topbar-unconfirmed')).toHaveCount(0);
    await login(page, 'choi@medilux.test');
    await expect(page).toHaveURL(/\/history\?period=7d&page=2$/);
    await expect(page.getByTestId('topbar-pharmacy')).toHaveText('메디약국');
    // 새로고침해도 세션이 남는다(서버 쿠키 가정).
    await page.reload();
    await expect(page).toHaveURL(/\/history\?period=7d&page=2$/);
  });

  test('회원가입 대신 관리약사 초대를 안내(V1-106)', async ({ page }) => {
    await page.goto('/login');
    await expect(page.getByTestId('login-signup-note')).toHaveText('계정이 없나요? 약국의 관리약사에게 초대를 요청하세요. 초대 메일의 링크에서 비밀번호를 정하면 바로 로그인할 수 있습니다.');
    await expect(page.getByRole('link', { name: /회원가입/ })).toHaveCount(0);
  });

  test('빈 입력·형식 오류는 칸 옆에 표시하고 첫 오류 칸으로 포커스', async ({ page }) => {
    await page.goto('/login');
    await page.getByRole('button', { name: '로그인', exact: true }).click();
    await expect(page.locator('#login-email-error')).toHaveText('이메일을 입력하세요.');
    await expect(page.locator('#login-password-error')).toHaveText('비밀번호를 입력하세요.');
    await expect(page.getByLabel('이메일')).toBeFocused();
    await expect(page.getByLabel('이메일')).toHaveAttribute('aria-invalid', 'true');
    await page.getByLabel('이메일').fill('kim');
    await page.getByRole('button', { name: '로그인', exact: true }).click();
    await expect(page.locator('#login-email-error')).toContainText('이메일 형식을 확인하세요');
  });

  test('틀린 비밀번호와 없는 계정은 같은 문구, 비밀번호 칸을 비움', async ({ page }) => {
    await page.goto('/login');
    await login(page, 'kim@medilux.test', 'wrong-pass1');
    await expect(page.getByTestId('login-error')).toContainText('이메일 또는 비밀번호가 올바르지 않습니다');
    await expect(page.getByLabel('비밀번호', { exact: true })).toHaveValue('');
    await expect(page.getByLabel('이메일')).toHaveValue('kim@medilux.test');
    const first = await page.getByTestId('login-error').textContent();
    await login(page, 'nobody@medilux.test', 'wrong-pass1');
    await expect(page.getByTestId('login-error')).toHaveText(first ?? '');
    await expect(page).toHaveURL(/\/login$/);
  });

  test('같은 이메일로 5번 틀리면 시도 제한(429) 안내', async ({ page }) => {
    await page.goto('/login');
    for (let i = 0; i < 5; i += 1) {
      await login(page, 'choi@medilux.test', `wrong-${i}aa`);
      await expect(page.getByTestId('login-error')).toContainText('올바르지 않습니다');
    }
    await login(page, 'choi@medilux.test');
    await expect(page.getByTestId('login-error')).toContainText('로그인 시도가 너무 많습니다');
  });

  test('비밀번호 보기 버튼은 키보드로 켜고 끔', async ({ page }) => {
    await page.goto('/login');
    const input = page.getByLabel('비밀번호', { exact: true });
    await input.fill('abc12345');
    await expect(input).toHaveAttribute('type', 'password');
    await page.getByRole('button', { name: '비밀번호 보기' }).focus();
    await page.keyboard.press('Enter');
    await expect(input).toHaveAttribute('type', 'text');
    await expect(page.getByRole('button', { name: '비밀번호 보기' })).toHaveAttribute('aria-pressed', 'true');
  });

  test('외부 주소로 돌려보내지 않음(열린 리디렉션 방지)', async ({ page }) => {
    await page.goto('/login');
    // 로그인 화면에 다른 사이트 주소를 돌아갈 곳으로 넣어 둔다(React Router의 location.state).
    await page.evaluate(() => {
      history.replaceState({ usr: { from: '//evil.example/live' }, key: 'evil', idx: 0 }, '', '/login');
      dispatchEvent(new PopStateEvent('popstate'));
    });
    await login(page, 'choi@medilux.test');
    await expect(page).toHaveURL('http://localhost:5173/live');
  });
});

test.describe('약국 선택(S-02)', () => {
  test.use({ signedIn: false });

  test('소속 약국이 여러 곳이면 로그인 후 고르고 원래 주소로, 상단바에 약국명', async ({ page }) => {
    await page.goto('/inspections/DEMO-008');
    await login(page, 'kim@medilux.test');
    await expect(page).toHaveURL(/\/select-pharmacy$/);
    await expect(heading(page)).toHaveText('약국 선택');
    await expect(page.getByText('김약사님은 약국 2곳에 소속돼 있습니다')).toBeVisible();
    await page.getByRole('button', { name: '하나약국' }).click();
    await expect(page).toHaveURL(/\/inspections\/DEMO-008$/);
    await expect(page.getByTestId('topbar-pharmacy')).toHaveText('하나약국');
  });

  test('약국 접근 권한 없음(403)은 로그아웃시키지 않고 그 자리에서 안내', async ({ page }) => {
    await page.goto('/login');
    await openDevPanel(page);
    await page.getByText('약국 선택을 권한 없음(403)으로 거부').click();
    await login(page, 'kim@medilux.test');
    await page.getByRole('button', { name: '메디약국' }).click();
    await expect(page.getByTestId('pharmacy-error')).toContainText('이 약국에 접근할 권한이 없습니다');
    await expect(page).toHaveURL(/\/select-pharmacy$/);
    await expect(page.getByRole('button', { name: '하나약국' })).toBeVisible();
  });

  test('소속 약국이 없으면 안내하고 다른 계정으로 로그인할 수 있음', async ({ page }) => {
    await page.goto('/login');
    await login(page, 'han@medilux.test');
    await expect(page.getByTestId('no-pharmacy')).toContainText('소속된 약국이 없습니다');
    await page.getByRole('button', { name: '다른 계정으로 로그인' }).click();
    await expect(heading(page)).toHaveText('로그인');
  });

  test('약국을 고르지 않고 다른 계정으로 로그인', async ({ page }) => {
    await page.goto('/login');
    await login(page, 'kim@medilux.test');
    await page.getByRole('button', { name: '다른 계정으로 로그인' }).click();
    await expect(page).toHaveURL(/\/login$/);
    await page.goto('/live');
    await expect(page).toHaveURL(/\/login$/);
  });
});

test.describe('상단의 AMPI', () => {
  test('만료돼 돌아온 로그인 화면에서 눌러도 안내·입력한 이메일·돌아갈 화면이 남는다', async ({ page }) => {
    await page.goto('/history?period=7d');
    await expect(page.locator('#history-result-title')).toContainText('조회 결과');
    await openDevPanel(page);
    await page.getByRole('button', { name: '서버 세션 만료(다음 요청부터 401)' }).click();
    await page.getByRole('button', { name: '조회', exact: true }).click();
    await page.getByRole('button', { name: '다시 로그인' }).click();
    await expect(page.getByTestId('login-reason')).toContainText('로그인이 만료됐습니다');
    await page.getByLabel('이메일').fill('choi@medilux.test');
    await brandLink(page).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByTestId('login-reason')).toContainText('로그인이 만료됐습니다');
    await expect(page.getByLabel('이메일')).toHaveValue('choi@medilux.test');
    await login(page, 'choi@medilux.test');
    await expect(page).toHaveURL(/\/history\?period=7d$/);
  });

  test('약국 변경 화면에서 누르면 약국을 바꾸지 않고 실시간 검수로 간다', async ({ page }) => {
    await page.goto('/history');
    await openUserMenu(page);
    await page.getByRole('menuitem', { name: '약국 변경' }).click();
    await expect(heading(page)).toHaveText('약국 선택');
    await brandLink(page).click();
    await expect(page).toHaveURL(/\/live$/);
    await expect(page.getByTestId('topbar-pharmacy')).toHaveText('메디약국');
  });

  test.describe('로그인하기 전', () => {
    test.use({ signedIn: false });

    test('비밀번호 재설정에서 누르면 로그인 화면으로 간다', async ({ page }) => {
      await page.goto('/password-reset');
      await expect(heading(page)).toHaveText('비밀번호 재설정');
      await brandLink(page).click();
      await expect(page).toHaveURL(/\/login$/);
      await expect(heading(page)).toHaveText('로그인');
    });

    test('약국을 아직 고르지 않았으면 약국 선택에 머물고, 고르면 열려던 화면으로 간다', async ({ page }) => {
      await page.goto('/inspections/DEMO-008');
      await login(page, 'kim@medilux.test');
      await expect(heading(page)).toHaveText('약국 선택');
      await brandLink(page).click();
      await expect(page).toHaveURL(/\/select-pharmacy$/);
      await page.getByRole('button', { name: '하나약국' }).click();
      await expect(page).toHaveURL(/\/inspections\/DEMO-008$/);
    });
  });
});

test.describe('로그인한 뒤 뒤로 가기', () => {
  test.use({ signedIn: false });
  const person = (page: Page) => page.getByTestId('user-menu');
  const countdown = (page: Page) => stillSignedIn(page).locator('.idle-countdown');
  const keepUsing = (page: Page) => stillSignedIn(page).getByRole('button', { name: '계속 사용' });
  /** 지금 화면에 머물 수도 있는 뒤로 가기. page.goBack은 화면이 바뀌기를 기다린다. */
  const pressBack = (page: Page) => page.evaluate(() => history.back());

  /** 로그인하지 않은 채 주소를 열고, 로그인해 그 화면으로 들어간다. */
  async function enter(page: Page, url = '/live') {
    await page.goto(url);
    await login(page, 'choi@medilux.test');
    await expect(person(page)).toHaveAttribute('aria-label', /최약사/);
  }

  test('보던 화면을 하나씩 거쳐 로그인 화면이 나오고, 앞으로 가기나 "계속 사용"으로 그대로 돌아온다', async ({ page }) => {
    await enter(page);
    await page.getByRole('link', { name: '검수 이력', exact: true }).click();
    await expect(heading(page)).toHaveText('검수 이력');
    await page.goBack();
    await expect(heading(page)).toHaveText('실시간 검수');
    await page.goBack();
    await expect(heading(page)).toHaveText('로그인');
    await expect(stillSignedIn(page)).toContainText('최약사님이 아직 로그인돼 있습니다');
    await expect(stillSignedIn(page)).toContainText('뒤 자동으로 로그아웃됩니다');
    await page.goForward();
    await expect(heading(page)).toHaveText('실시간 검수');
    await page.goBack();
    await keepUsing(page).click();
    await expect(heading(page)).toHaveText('실시간 검수');
    await expect(person(page)).toHaveAttribute('aria-label', /최약사/);
  });

  test('30초가 지나면 로그아웃되고, 앞으로 가기를 눌러도 로그인 화면이다', async ({ page }) => {
    await page.clock.install();
    await enter(page);
    await page.goBack();
    await expect(stillSignedIn(page)).toBeVisible();
    // 다음 사람이 이메일을 적는 중이어도 적은 글자와 입력 위치를 그대로 둔다.
    await page.getByLabel('이메일').fill('kim@medilux.test');
    await page.clock.fastForward(27_000);
    await expect(countdown(page)).toHaveText(/^[123]초$/);
    await page.clock.fastForward(4_000);
    await expect(stillSignedIn(page)).toHaveCount(0);
    await expect(page.getByTestId('login-reason')).toHaveText('로그아웃했습니다.');
    await expect(page.getByLabel('이메일')).toHaveValue('kim@medilux.test');
    await expect(page.getByLabel('이메일')).toBeFocused();
    await page.goForward();
    await expect(heading(page)).toHaveText('로그인');
    await expect(person(page)).toHaveCount(0);
    await page.goto('/live');
    await expect(page).toHaveURL(/\/login$/);
  });

  test('"지금 로그아웃"을 누르면 기다리지 않고 끝나고, 이메일 칸에서 시작한다', async ({ page }) => {
    await enter(page);
    await page.goBack();
    await stillSignedIn(page).getByRole('button', { name: '지금 로그아웃' }).press('Enter');
    await expect(page.getByTestId('login-reason')).toHaveText('로그아웃했습니다.');
    await expect(page.getByLabel('이메일')).toBeFocused();
    await page.goForward();
    await expect(heading(page)).toHaveText('로그인');
    await expect(person(page)).toHaveCount(0);
  });

  test('약국이 여러 곳이면 약국 선택을 건너뛰고, 고르기 전이었으면 다시 고를 수 있다', async ({ page }) => {
    await page.goto('/live');
    await login(page, 'kim@medilux.test');
    await expect(heading(page)).toHaveText('약국 선택');
    await page.goBack();
    await keepUsing(page).click();
    await page.getByRole('button', { name: '메디약국' }).click();
    await expect(heading(page)).toHaveText('실시간 검수');
    await page.goBack();
    await expect(heading(page)).toHaveText('로그인');
    await expect(stillSignedIn(page)).toContainText('김약사님이');
  });

  test('운영자도 로그인 화면으로 나왔다가 콘솔로 돌아온다', async ({ page }) => {
    await page.goto('/admin');
    await login(page, 'oper@medilux.test');
    await expect(page).toHaveURL(/\/admin$/);
    await page.goBack();
    await expect(stillSignedIn(page)).toContainText('김운영님이');
    await keepUsing(page).click();
    await expect(page).toHaveURL(/\/admin$/);
  });

  test('다음 사람이 로그인하면 앞사람이 보던 화면이 아니라 처음 화면이 열린다', async ({ page }) => {
    await enter(page, '/history?period=7d');
    await page.goBack();
    await expect(stillSignedIn(page)).toBeVisible();
    await login(page, 'park@medilux.test');
    await expect(person(page)).toHaveAttribute('aria-label', /박약사/);
    await expect(page).toHaveURL(/\/live$/);
  });

  test('앞사람이 로그아웃한 뒤 로그인했으면, 더 뒤로 가거나 AMPI를 눌러도 로그인 화면에 머문다', async ({ page }) => {
    await enter(page);
    await page.getByRole('link', { name: '통계', exact: true }).click();
    await expect(heading(page)).toHaveText('검수 통계');
    await openUserMenu(page);
    await page.getByRole('menuitem', { name: '로그아웃' }).click();
    await login(page, 'park@medilux.test');
    await expect(heading(page)).toHaveText('실시간 검수');
    await page.goBack();
    await expect(stillSignedIn(page)).toContainText('박약사님이');
    for (const press of [() => pressBack(page), () => brandLink(page).click()]) {
      await press();
      await page.waitForTimeout(300);
      await expect(heading(page)).toHaveText('로그인');
      await expect(stillSignedIn(page)).toBeVisible();
    }
    await keepUsing(page).click();
    await expect(heading(page)).toHaveText('실시간 검수');
    await expect(person(page)).toHaveAttribute('aria-label', /박약사/);
  });

  test('자동 로그아웃된 뒤 다시 로그인했어도 로그인 화면이 나오고, 지난 안내는 남지 않는다', async ({ page }) => {
    await page.clock.install();
    await enter(page, '/history?period=7d');
    await page.clock.fastForward(15 * 60_000);
    await expect(page.getByTestId('login-reason')).toContainText('자동으로 로그아웃했습니다');
    await login(page, 'choi@medilux.test');
    await expect(page).toHaveURL(/\/history\?period=7d$/);
    await pressBack(page);
    await expect(stillSignedIn(page)).toContainText('최약사님이 아직 로그인돼 있습니다');
    await expect(page.getByTestId('login-reason')).toHaveCount(0);
    await keepUsing(page).click();
    await expect(page).toHaveURL(/\/history\?period=7d$/);
  });

  test('비밀번호 재설정으로 가면 남아 있던 로그인을 끝낸다', async ({ page }) => {
    await enter(page);
    await page.goBack();
    await expect(stillSignedIn(page)).toBeVisible();
    await page.getByRole('link', { name: '비밀번호를 잊으셨나요?' }).click();
    await expect(heading(page)).toHaveText('비밀번호 재설정');
    await page.goto('/live');
    await expect(page).toHaveURL(/\/login$/);
  });

  test('저장하지 않은 판정이 있으면 로그인 화면으로 나가기 전에 묻는다', async ({ page }) => {
    await enter(page, '/inspections/DEMO-001');
    await page.getByLabel('메모').fill('확인 중');
    await pressBack(page);
    await expect(page.getByRole('dialog')).toContainText('저장하지 않은 판정이 있습니다');
    await page.getByRole('button', { name: '계속 입력' }).press('Enter');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByLabel('메모')).toHaveValue('확인 중');
    await pressBack(page);
    await page.getByRole('button', { name: '저장하지 않고 이동' }).press('Enter');
    await expect(heading(page)).toHaveText('로그인');
    await expect(stillSignedIn(page)).toBeVisible();
  });

  test('새로고침해도 로그인 화면에 머물고 남은 시간을 이어서 센다', async ({ page }) => {
    await page.clock.install();
    await enter(page);
    await page.goBack();
    await expect(stillSignedIn(page)).toBeVisible();
    await page.clock.fastForward(18_000);
    await page.reload();
    await expect(countdown(page)).toHaveText(/^1[12]초$/);
    // 안내의 버튼에 있던 키보드 위치는 안내가 사라져도 잃지 않는다.
    await keepUsing(page).focus();
    await page.clock.fastForward(13_000);
    await expect(page.getByTestId('login-reason')).toHaveText('로그아웃했습니다.');
    await expect(page.getByLabel('이메일')).toBeFocused();
  });

  test('컴퓨터 시계가 뒤로 가도 30초보다 오래 남겨 두지 않는다', async ({ page }) => {
    await enter(page);
    await page.goBack();
    await expect(stillSignedIn(page)).toBeVisible();
    await page.evaluate(() => localStorage.setItem('medilux.leftAt', String(Date.now() + 3_600_000)));
    await page.reload();
    await expect(countdown(page)).toHaveText(/^(30|2\d)초$/);
  });
});

test.describe('사용자 메뉴·로그아웃(V1-604)', () => {
  test('사용자 정보 표시, 약국 변경 후 보던 화면으로', async ({ page }) => {
    await page.goto('/history?period=7d');
    await openUserMenu(page);
    await expect(page.getByTestId('user-menu-info')).toContainText('김약사');
    await expect(page.getByTestId('user-menu-info')).toContainText('kim@medilux.test');
    await expect(page.getByTestId('user-menu-info')).toContainText('관리약사 · 메디약국');
    // 메뉴가 좁은 아바타 영역에 갇혀 글자 단위로 줄바꿈되지 않아야 한다.
    expect((await page.getByTestId('user-menu-info').boundingBox())!.height).toBeLessThan(100);
    await page.getByRole('menuitem', { name: '약국 변경' }).click();
    await expect(page).toHaveURL(/\/select-pharmacy$/);
    await expect(page.getByRole('button', { name: /메디약국/ })).toContainText('지금 선택됨');
    await page.getByRole('button', { name: /하나약국/ }).click();
    await expect(page).toHaveURL(/\/history\?period=7d$/);
    await expect(page.getByTestId('topbar-pharmacy')).toHaveText('하나약국');
  });

  test('키보드로 사용자 메뉴를 열고 로그아웃', async ({ page }) => {
    await page.goto('/live');
    await page.getByTestId('user-menu').focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('user-menu-info')).toBeVisible();
    // 열면 첫 항목으로 포커스가 간다.
    await expect(page.getByRole('menuitem', { name: '약국 변경' })).toBeFocused();
    // 김약사는 관리약사라 "계정 관리"(4-3단계)가 사이에 있다.
    await page.keyboard.press('ArrowDown');
    await expect(page.getByRole('menuitem', { name: '계정 관리' })).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(page.getByRole('menuitem', { name: '설정' })).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(page.getByRole('menuitem', { name: '로그아웃' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/login$/);
  });

  test('이력에서 연 판정 화면에서 약국을 바꿔도 복귀 링크는 이력으로', async ({ page }) => {
    await page.goto('/history?period=7d');
    await expect(page.locator('#history-result-title')).toContainText('조회 결과');
    await page.locator('a.table-link').first().click();
    await expect(page.locator('.back-link')).toContainText('검수 이력으로');
    await openUserMenu(page);
    await page.getByRole('menuitem', { name: '약국 변경' }).click();
    await page.getByRole('button', { name: /하나약국/ }).click();
    await expect(page).toHaveURL(/\/inspections\//);
    await expect(page.locator('.back-link')).toContainText('검수 이력으로');
  });

  test('로그아웃: 저장하지 않은 판정이 있으면 먼저 확인, 로그아웃 후에는 업무 화면에 들어갈 수 없음', async ({ page }) => {
    await page.goto('/inspections/DEMO-001');
    await page.getByLabel('메모').fill('확인 중');
    await openUserMenu(page);
    await page.getByRole('menuitem', { name: '로그아웃' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('저장하지 않은 판정이 있습니다');
    await dialog.getByRole('button', { name: '계속 입력' }).click();
    await expect(page.getByLabel('메모')).toHaveValue('확인 중');
    await openUserMenu(page);
    await page.getByRole('menuitem', { name: '로그아웃' }).click();
    await page.getByRole('dialog').getByRole('button', { name: '저장하지 않고 이동' }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByTestId('login-reason')).toHaveText('로그아웃했습니다.');
    await page.goto('/inspections/DEMO-001');
    await expect(page).toHaveURL(/\/login$/);
    await expect(heading(page)).toHaveText('로그인');
  });
});

test.describe('세션 사용자로 판정(4-1 재판정 조건)', () => {
  test('판정자는 로그인한 약사, 다른 약사로 로그인하면 재판정 전에 다시 확인', async ({ page }) => {
    await page.goto('/live');
    await page.getByRole('link', { name: '1호기 #0142 약포지 확인' }).click();
    await expect(heading(page)).toHaveText('1호기 · #0142 약포지 판정');
    await chooseDecision(page, 'AI 오검출');
    await page.getByRole('button', { name: '판정 저장' }).click();
    await expect(page.locator('.flash-notice')).toContainText('김약사');
    // 내 판정은 확인 없이 바로 수정(새로고침하면 가상 저장소가 초기화되므로 앱 안에서 이동)
    await softNavigate(page, '/inspections/DEMO-001');
    await page.getByRole('button', { name: '판정 변경' }).click();
    await expect(page.getByRole('form', { name: '약사 판정 변경' })).toBeVisible();
    await page.getByRole('button', { name: '변경 취소' }).click();
    // 최약사로 다시 로그인 → 김약사 판정은 재확인
    await openUserMenu(page);
    await page.getByRole('menuitem', { name: '로그아웃' }).click();
    await login(page, 'choi@medilux.test');
    await expect(page).toHaveURL(/\/live$/);
    await softNavigate(page, '/inspections/DEMO-001');
    await expect(page.getByText('김약사의 판정입니다.', { exact: false })).toBeVisible();
    await page.getByRole('button', { name: '판정 변경' }).click();
    await expect(page.getByRole('dialog')).toContainText('다른 약사의 판정을 변경할까요?');
  });
});

test.describe('401·자동 로그아웃(V1-103)', () => {
  test('저장 중 401: 만료 창 → 다시 로그인하면 같은 판정 화면으로', async ({ page }) => {
    await page.goto('/live');
    await page.getByRole('link', { name: '1호기 #0142 약포지 확인' }).click();
    await expect(heading(page)).toHaveText('1호기 · #0142 약포지 판정');
    await openDevPanel(page);
    await page.getByRole('button', { name: '서버 세션 만료(다음 요청부터 401)' }).click();
    await chooseDecision(page, 'AI 오검출');
    await page.getByRole('button', { name: '판정 저장' }).click();
    const dialog = page.getByRole('dialog', { name: '로그인이 만료됐습니다' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('button', { name: '다시 로그인' })).toBeFocused();
    await expect(page.locator('.save-error')).toContainText('로그인이 만료돼 저장하지 못했습니다');
    await dialog.getByRole('button', { name: '다시 로그인' }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByTestId('login-reason')).toContainText('로그인이 만료됐습니다');
    await login(page, 'choi@medilux.test');
    await expect(page).toHaveURL(/\/inspections\/DEMO-001$/);
    await expect(page.getByTestId('topbar-unconfirmed')).toHaveAttribute('aria-label', '미확인 3건');
  });

  test('이력 조회 401도 만료 창', async ({ page }) => {
    await page.goto('/history');
    await expect(page.locator('#history-result-title')).toContainText('조회 결과');
    await openDevPanel(page);
    await page.getByRole('button', { name: '서버 세션 만료(다음 요청부터 401)' }).click();
    await page.getByRole('button', { name: '조회', exact: true }).click();
    await expect(page.getByRole('dialog', { name: '로그인이 만료됐습니다' })).toBeVisible();
  });

  test('미사용 경고 → "계속 사용"으로 연장, 다시 두면 로그아웃되고 다시 로그인하면 보던 화면으로', async ({ page }) => {
    await page.goto('/history?period=7d');
    await setIdle(page, 4, 3);
    const warning = page.getByRole('dialog', { name: '곧 자동으로 로그아웃됩니다' });
    await expect(warning).toBeVisible({ timeout: 4000 });
    await expect(warning.getByRole('button', { name: '계속 사용' })).toBeFocused();
    await expect(page.getByTestId('idle-unsaved')).toHaveCount(0);
    await warning.getByRole('button', { name: '계속 사용' }).click();
    await expect(warning).toBeHidden();
    await expect(page).toHaveURL(/\/history\?period=7d$/);
    // 손대지 않으면 로그아웃
    await expect(page).toHaveURL(/\/login$/, { timeout: 8000 });
    await expect(page.getByTestId('login-reason')).toContainText('자동으로 로그아웃했습니다');
    await login(page, 'choi@medilux.test');
    await expect(page).toHaveURL(/\/history\?period=7d$/);
  });

  test('저장하지 않은 판정이 있으면 경고 창에 함께 알림(팀 결정 19)', async ({ page }) => {
    await page.goto('/live');
    await setIdle(page, 4, 3);
    await page.getByRole('link', { name: '1호기 #0142 약포지 확인' }).click();
    await page.getByLabel('메모').fill('확인 중');
    await expect(page.getByTestId('idle-unsaved')).toContainText('저장하지 않은 판정이 있습니다', { timeout: 4000 });
    await page.getByRole('button', { name: '계속 사용' }).click();
    await expect(page.getByLabel('메모')).toHaveValue('확인 중');
  });
});

test.describe('비밀번호 재설정(S-01R)', () => {
  test.use({ signedIn: false });

  test('메일 요청 → 링크 → 규칙·불일치 오류 → 변경 → 새 비밀번호로 로그인, 쓴 링크는 다시 못 씀', async ({ page }) => {
    await page.goto('/login');
    await page.getByRole('link', { name: '비밀번호를 잊으셨나요?' }).click();
    await expect(heading(page)).toHaveText('비밀번호 재설정');
    await page.getByLabel('이메일').fill('choi@medilux.test');
    await page.getByRole('button', { name: '재설정 메일 받기' }).click();
    await expect(page.getByTestId('reset-sent')).toContainText('등록된 계정이면');
    await openDevPanel(page);
    const link = page.getByTestId('dev-mail').getByRole('link', { name: '재설정 링크 열기' });
    const href = await link.getAttribute('href');
    await link.click();
    await expect(heading(page)).toHaveText('새 비밀번호 설정');
    await page.getByLabel('새 비밀번호', { exact: true }).fill('short1');
    await page.getByRole('button', { name: '비밀번호 바꾸기' }).click();
    await expect(page.locator('#new-password-error')).toContainText('비밀번호 규칙에 맞지 않습니다');
    await expect(page.getByLabel('새 비밀번호', { exact: true })).toBeFocused();
    await page.getByLabel('새 비밀번호', { exact: true }).fill('newpass123');
    await page.getByLabel('새 비밀번호 확인').fill('newpass124');
    await page.getByRole('button', { name: '비밀번호 바꾸기' }).click();
    await expect(page.locator('#new-password-confirm-error')).toContainText('비밀번호가 서로 다릅니다');
    await page.getByLabel('새 비밀번호 확인').fill('newpass123');
    await page.getByRole('button', { name: '비밀번호 바꾸기' }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByTestId('login-reason')).toContainText('비밀번호를 바꿨습니다');
    await login(page, 'choi@medilux.test');
    await expect(page.getByTestId('login-error')).toContainText('올바르지 않습니다');
    await login(page, 'choi@medilux.test', 'newpass123');
    await expect(page).toHaveURL(/\/live$/);
    // 같은 링크를 다시 열면 만료 안내(앱 안 이동: 새로고침하면 가상 서버가 초기화된다)
    await page.evaluate(next => { history.pushState({}, '', next); dispatchEvent(new PopStateEvent('popstate')); }, href!);
    await expect(heading(page)).toHaveText('링크가 만료됐거나 이미 사용됐습니다');
  });

  test('없는 계정도 같은 안내(계정 존재 여부를 드러내지 않음)', async ({ page }) => {
    await page.goto('/password-reset');
    await page.getByLabel('이메일').fill('nobody@medilux.test');
    await page.getByRole('button', { name: '재설정 메일 받기' }).click();
    await expect(page.getByTestId('reset-sent')).toContainText('등록된 계정이면');
  });

  test('잘못된 링크는 다시 요청하게 안내', async ({ page }) => {
    await page.goto('/password-reset/new?token=bad-token');
    await expect(heading(page)).toHaveText('링크가 만료됐거나 이미 사용됐습니다');
    await page.getByRole('link', { name: '재설정 메일 다시 받기' }).click();
    await expect(heading(page)).toHaveText('비밀번호 재설정');
  });
});
