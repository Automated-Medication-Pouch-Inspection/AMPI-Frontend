import type { Page } from '@playwright/test';
import { expect, openDevPanel, setDevCheckbox, softNavigate, test } from './fixtures';

// 4-3단계: 계정 관리(S-09) — 계정 목록(V1-105), 초대·초대 수락(V1-106), 역할 지정(V1-107), 비활성화(V1-108).
// 가상 계정 서버(src/mocks/mockAccounts.ts) 기준. 기본 세션은 김약사(메디약국 관리약사).
// 메디약국 시연 계정: 김약사(관리약사), 박약사·최약사(약사), 이약사(비활성), new@medilux.test(초대 대기). 비밀번호 공통 medilux123(테스트 값).

const PASSWORD = 'medilux123';
const NEW_PASSWORD = 'welcome2026';
const heading = (page: Page) => page.getByRole('heading', { level: 1 });
const row = (page: Page, text: string) => page.locator('.accounts-table tbody tr.ant-table-row').filter({ hasText: text });
const statusOf = (page: Page, text: string) => row(page, text).locator('.status-tag');
const message = (page: Page) => page.getByTestId('accounts-message');
const dialog = (page: Page) => page.getByRole('dialog');

async function login(page: Page, email: string, password = PASSWORD) {
  await page.getByLabel('이메일').fill(email);
  await page.getByLabel('비밀번호', { exact: true }).fill(password);
  await page.getByRole('button', { name: '로그인', exact: true }).click();
}

async function openAccounts(page: Page) {
  await page.goto('/live');
  await page.getByTestId('user-menu').click();
  await page.getByRole('menuitem', { name: '계정 관리' }).click();
  await expect(heading(page)).toHaveText('계정 관리');
  await expect(row(page, 'kim@medilux.test')).toBeVisible();
}

async function invite(page: Page, email: string, role: '약사' | '관리약사' = '약사') {
  await page.getByRole('button', { name: '계정 초대' }).click();
  await expect(dialog(page).getByLabel('이메일')).toBeFocused();
  await dialog(page).getByLabel('이메일').fill(email);
  await dialog(page).getByRole('radio', { name: role, exact: true }).check();
  await dialog(page).getByRole('button', { name: '초대 보내기' }).click();
}

async function confirm(page: Page, button: string) {
  await dialog(page).getByRole('button', { name: button }).click();
  await expect(dialog(page)).toBeHidden();
}

async function signOutFromMenu(page: Page) {
  await page.getByTestId('user-menu').click();
  await page.getByRole('menuitem', { name: '로그아웃' }).click();
  await expect(heading(page)).toHaveText('로그인');
}

test.describe('계정 목록(S-09·V1-105)', () => {
  test('관리약사는 사용자 메뉴로 들어가고, 이름·이메일·역할·상태를 봄', async ({ page }) => {
    await openAccounts(page);
    // 메뉴는 닫히고, 상단 탭은 어느 것도 선택되지 않는다(Figma 수정 요청).
    await expect(page.getByTestId('user-menu-info')).toBeHidden();
    await expect(page.locator('.topnav a.active')).toHaveCount(0);
    await expect(page.getByTestId('accounts-summary')).toHaveText('전체 5개 · 활성 3 · 대기 1 · 비활성 1');
    await expect(row(page, 'kim@medilux.test')).toContainText('김약사 (나)');
    await expect(row(page, 'kim@medilux.test')).toContainText('관리약사');
    await expect(statusOf(page, 'kim@medilux.test')).toHaveText('활성');
    await expect(row(page, 'new@medilux.test')).toContainText('초대 수락 전');
    await expect(statusOf(page, 'new@medilux.test')).toHaveText('대기');
    await expect(statusOf(page, 'lee@medilux.test')).toHaveText('비활성');
    // 본인은 비활성화 버튼 대신 이유를 보여 준다.
    await expect(row(page, 'kim@medilux.test').getByRole('button', { name: /비활성화/ })).toHaveCount(0);
    await expect(row(page, 'kim@medilux.test')).toContainText('본인 계정은 다른 관리약사가 비활성화할 수 있습니다.');
  });

  test('목록을 불러오지 못하면 알리고 다시 시도할 수 있음', async ({ page }) => {
    await page.goto('/live');
    await setDevCheckbox(page, '계정 요청을 서버 오류로 실패시키기', true);
    await softNavigate(page, '/accounts');
    await expect(page.getByText('계정 목록을 불러오지 못했습니다')).toBeVisible();
    await setDevCheckbox(page, '계정 요청을 서버 오류로 실패시키기', false);
    await page.getByRole('button', { name: '다시 시도' }).click();
    await expect(row(page, 'kim@medilux.test')).toBeVisible();
  });

  test('로그인이 만료된 뒤 요청하면 만료 창', async ({ page }) => {
    await openAccounts(page);
    await openDevPanel(page);
    await page.getByRole('button', { name: '서버 세션 만료(다음 요청부터 401)' }).click();
    await row(page, 'new@medilux.test').getByRole('button', { name: /초대 다시 보내기/ }).click();
    await expect(page.getByRole('dialog', { name: '로그인이 만료됐습니다' })).toBeVisible();
  });
});

test.describe('권한(서버 검사)', () => {
  test.use({ signedIn: false });

  test('약사에게는 메뉴가 없고, 주소로 들어오면 서버 403 안내', async ({ page }) => {
    await page.goto('/login');
    await login(page, 'choi@medilux.test');
    await expect(page).toHaveURL(/\/live$/);
    await page.getByTestId('user-menu').click();
    await expect(page.getByTestId('user-menu-info')).toContainText('약사 · 메디약국');
    await expect(page.getByRole('menuitem', { name: '계정 관리' })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await softNavigate(page, '/accounts');
    await expect(heading(page)).toHaveText('관리약사만 계정을 관리할 수 있습니다');
    await expect(page.getByRole('link', { name: '실시간 검수로' })).toBeVisible();
  });

  test('비활성화된 계정으로 로그인하면 비활성 안내(비밀번호가 맞을 때만)', async ({ page }) => {
    await page.goto('/login');
    await login(page, 'lee@medilux.test', 'wrong-pass1');
    await expect(page.getByTestId('login-error')).toContainText('이메일 또는 비밀번호가 올바르지 않습니다');
    await login(page, 'lee@medilux.test');
    await expect(page.getByTestId('login-error')).toContainText('비활성화된 계정입니다');
    await expect(page).toHaveURL(/\/login$/);
  });
});

test.describe('계정 초대(V1-106)', () => {
  test('입력 오류·이미 있는 이메일은 칸 옆에, 초대하면 목록에 대기로', async ({ page }) => {
    await openAccounts(page);
    await page.getByRole('button', { name: '계정 초대' }).click();
    await dialog(page).getByRole('button', { name: '초대 보내기' }).click();
    await expect(dialog(page).locator('#invite-email-error')).toHaveText('이메일을 입력하세요.');
    await expect(dialog(page).getByLabel('이메일')).toBeFocused();
    await dialog(page).getByLabel('이메일').fill('choi@medilux.test');
    await dialog(page).getByRole('button', { name: '초대 보내기' }).click();
    await expect(dialog(page).locator('#invite-email-error')).toContainText('이미 등록된 이메일입니다');
    await dialog(page).getByLabel('이메일').fill('new@medilux.test');
    await dialog(page).getByRole('button', { name: '초대 보내기' }).click();
    await expect(dialog(page).locator('#invite-email-error')).toContainText('이미 초대한 이메일입니다');
    await dialog(page).getByRole('button', { name: '취소' }).click();
    await expect(dialog(page)).toBeHidden();

    await invite(page, 'jung@medilux.test', '관리약사');
    await expect(dialog(page)).toBeHidden();
    await expect(message(page)).toContainText('jung@medilux.test에 초대 메일을 보냈습니다');
    await expect(message(page)).toBeFocused();
    await expect(row(page, 'jung@medilux.test')).toContainText('관리약사');
    await expect(statusOf(page, 'jung@medilux.test')).toHaveText('대기');
    await openDevPanel(page);
    await expect(page.getByTestId('dev-mail')).toContainText('jung@medilux.test에 보낸 초대 메일');
  });

  test('다른 약국이 이미 초대한 이메일은 받지 않음(같은 이메일 계정 중복 방지)', async ({ page }) => {
    await openAccounts(page);
    await invite(page, 'jung@medilux.test');
    await expect(statusOf(page, 'jung@medilux.test')).toHaveText('대기');
    await page.getByTestId('user-menu').click();
    await page.getByRole('menuitem', { name: '약국 변경' }).click();
    await page.getByRole('button', { name: /하나약국/ }).click();
    await expect(heading(page)).toHaveText('계정 관리');
    await expect(row(page, 'kim@medilux.test')).toBeVisible();
    await expect(row(page, 'jung@medilux.test')).toHaveCount(0);
    await page.getByRole('button', { name: '계정 초대' }).click();
    await dialog(page).getByLabel('이메일').fill('jung@medilux.test');
    await dialog(page).getByRole('button', { name: '초대 보내기' }).click();
    await expect(dialog(page).locator('#invite-email-error')).toContainText('이미 등록된 이메일입니다');
  });

  test('초대 링크로 이름·비밀번호를 정하면 활성, 새 계정으로 로그인', async ({ page }) => {
    await openAccounts(page);
    await invite(page, 'jung@medilux.test');
    await expect(statusOf(page, 'jung@medilux.test')).toHaveText('대기');
    await signOutFromMenu(page);

    await openDevPanel(page);
    await page.getByTestId('dev-mail').getByRole('link', { name: '초대 링크 열기' }).click();
    await expect(heading(page)).toHaveText('초대 수락');
    await expect(page.getByTestId('invite-summary')).toContainText('메디약국에서 약사로 초대했습니다');
    await expect(page.getByLabel('이메일')).toHaveValue('jung@medilux.test');
    // 입력 오류는 칸 옆에, 첫 오류 칸으로 포커스
    await page.getByRole('button', { name: '계정 만들기' }).click();
    await expect(page.locator('#invite-name-error')).toHaveText('이름을 입력하세요.');
    await expect(page.getByLabel('이름')).toBeFocused();
    await page.getByLabel('이름').fill('정약사');
    await page.getByLabel('새 비밀번호', { exact: true }).fill('short');
    await page.getByRole('button', { name: '계정 만들기' }).click();
    await expect(page.locator('#new-password-error')).toContainText('비밀번호 규칙에 맞지 않습니다');
    await page.getByLabel('새 비밀번호', { exact: true }).fill(NEW_PASSWORD);
    await page.getByLabel('새 비밀번호 확인').fill(NEW_PASSWORD);
    await page.getByRole('button', { name: '계정 만들기' }).click();

    await expect(heading(page)).toHaveText('로그인');
    await expect(page.getByTestId('login-reason')).toHaveText('계정을 만들었습니다. 새 비밀번호로 로그인하세요.');
    await login(page, 'jung@medilux.test', NEW_PASSWORD);
    await expect(page).toHaveURL(/\/live$/);
    await page.getByTestId('user-menu').click();
    await expect(page.getByTestId('user-menu-info')).toContainText('정약사');
    await expect(page.getByTestId('user-menu-info')).toContainText('약사 · 메디약국');
    await page.keyboard.press('Escape');
    await signOutFromMenu(page);

    // 관리약사 목록에서는 활성으로 보인다.
    await login(page, 'kim@medilux.test');
    await page.getByRole('button', { name: /메디약국/ }).click();
    await page.getByTestId('user-menu').click();
    await page.getByRole('menuitem', { name: '계정 관리' }).click();
    await expect(row(page, 'jung@medilux.test')).toContainText('정약사');
    await expect(statusOf(page, 'jung@medilux.test')).toHaveText('활성');
  });

  test('다시 보내면 이전 링크는 못 쓰고, 취소하면 목록에서 빠짐', async ({ page }) => {
    await openAccounts(page);
    await invite(page, 'jung@medilux.test');
    await openDevPanel(page);
    const firstLink = await page.getByTestId('dev-mail').getByRole('link', { name: '초대 링크 열기' }).getAttribute('href');
    await row(page, 'jung@medilux.test').getByRole('button', { name: /초대 다시 보내기/ }).click();
    await expect(message(page)).toContainText('이전 링크는 더 이상 쓸 수 없습니다');
    await expect(page.getByTestId('dev-mail').getByRole('link', { name: '초대 링크 열기' })).not.toHaveAttribute('href', firstLink ?? '');

    await row(page, 'jung@medilux.test').getByRole('button', { name: /초대 취소/ }).click();
    await expect(dialog(page)).toContainText('jung@medilux.test에 보낸 초대 링크를 더 이상 쓸 수 없게 됩니다');
    await confirm(page, '초대 취소');
    await expect(message(page)).toContainText('jung@medilux.test 초대를 취소했습니다');
    await expect(row(page, 'jung@medilux.test')).toHaveCount(0);

    await softNavigate(page, firstLink ?? '/invite');
    await expect(heading(page)).toHaveText('초대 링크가 만료됐거나 이미 사용됐습니다');
  });

  test('만료된 초대는 "초대 만료"로 보이고 링크는 안내 화면', async ({ page }) => {
    await openAccounts(page);
    await invite(page, 'jung@medilux.test');
    await openDevPanel(page);
    const link = await page.getByTestId('dev-mail').getByRole('link', { name: '초대 링크 열기' }).getAttribute('href');
    await page.getByRole('button', { name: '대기 중인 초대 링크 모두 만료' }).click();
    // 화면을 다시 열면 서버가 준 만료 시각으로 표시한다.
    await softNavigate(page, '/live');
    await softNavigate(page, '/accounts');
    await expect(statusOf(page, 'jung@medilux.test')).toHaveText('초대 만료');
    await expect(row(page, 'jung@medilux.test')).toContainText('링크가 만료됐습니다. 다시 보내세요.');
    await softNavigate(page, link ?? '/invite');
    await expect(heading(page)).toHaveText('초대 링크가 만료됐거나 이미 사용됐습니다');
  });
});

test.describe('역할 지정(V1-107)·비활성화(V1-108)', () => {
  test('약사를 관리약사로 바꾸기(확인 후)', async ({ page }) => {
    await openAccounts(page);
    await row(page, 'choi@medilux.test').getByRole('button', { name: /관리약사로 변경/ }).click();
    await expect(dialog(page)).toContainText('역할을 관리약사로 바꿀까요?');
    await confirm(page, '관리약사로 바꾸기');
    await expect(message(page)).toContainText('최약사의 역할을 관리약사로 바꿨습니다.');
    await expect(row(page, 'choi@medilux.test')).toContainText('관리약사');
    await expect(row(page, 'choi@medilux.test').getByRole('button', { name: /약사로 변경/ })).toBeVisible();
  });

  test('마지막 관리약사는 약사로 바꿀 수 없음(서버 409, 이유 안내)', async ({ page }) => {
    await openAccounts(page);
    await row(page, 'kim@medilux.test').getByRole('button', { name: /약사로 변경/ }).click();
    await expect(dialog(page)).toContainText('내 역할을 약사로 바꿀까요?');
    await confirm(page, '약사로 바꾸기');
    await expect(page.getByTestId('accounts-error')).toContainText('관리약사가 한 명 이상 있어야 합니다');
    await expect(page.getByTestId('accounts-error').locator('..')).toBeFocused();
    await expect(row(page, 'kim@medilux.test')).toContainText('관리약사');
  });

  test('다른 관리약사가 있으면 내 역할을 낮출 수 있고, 계정 관리에서 나감', async ({ page }) => {
    await openAccounts(page);
    await row(page, 'park@medilux.test').getByRole('button', { name: /관리약사로 변경/ }).click();
    await confirm(page, '관리약사로 바꾸기');
    await expect(row(page, 'park@medilux.test')).toContainText('관리약사');
    await row(page, 'kim@medilux.test').getByRole('button', { name: /약사로 변경/ }).click();
    await confirm(page, '약사로 바꾸기');
    await expect(page).toHaveURL(/\/live$/);
    await expect(page.locator('.flash-notice')).toContainText('역할을 약사로 바꿨습니다');
    await page.getByTestId('user-menu').click();
    await expect(page.getByTestId('user-menu-info')).toContainText('약사 · 메디약국');
    await expect(page.getByRole('menuitem', { name: '계정 관리' })).toHaveCount(0);
  });

  test('비활성화(삭제 아님, 판정 기록 보존 안내) 후 다시 활성화', async ({ page }) => {
    await openAccounts(page);
    await row(page, 'choi@medilux.test').getByRole('button', { name: /비활성화/ }).click();
    await expect(dialog(page)).toContainText('판정 기록은 그대로 남고');
    // 위험한 동작이라 창이 열리면 취소에 포커스. 취소(Esc)하면 그대로이고 포커스는 누른 버튼으로 돌아온다.
    await expect(dialog(page).getByRole('button', { name: '취소' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toBeHidden();
    await expect(row(page, 'choi@medilux.test').getByRole('button', { name: /비활성화/ })).toBeFocused();
    await expect(statusOf(page, 'choi@medilux.test')).toHaveText('활성');
    await row(page, 'choi@medilux.test').getByRole('button', { name: /비활성화/ }).click();
    await confirm(page, '비활성화');
    await expect(message(page)).toContainText('최약사 계정을 비활성화했습니다. 판정 기록은 그대로 남습니다.');
    await expect(message(page)).toBeFocused();
    await expect(statusOf(page, 'choi@medilux.test')).toHaveText('비활성');
    await expect(page.getByTestId('accounts-summary')).toHaveText('전체 5개 · 활성 2 · 대기 1 · 비활성 2');
    await row(page, 'choi@medilux.test').getByRole('button', { name: /다시 활성화/ }).click();
    await expect(message(page)).toContainText('최약사 계정을 다시 활성화했습니다.');
    await expect(statusOf(page, 'choi@medilux.test')).toHaveText('활성');
  });

  test('비활성화된 약사는 로그인할 수 없음', async ({ page }) => {
    await openAccounts(page);
    await row(page, 'choi@medilux.test').getByRole('button', { name: /비활성화/ }).click();
    await confirm(page, '비활성화');
    await expect(statusOf(page, 'choi@medilux.test')).toHaveText('비활성');
    await signOutFromMenu(page);
    await login(page, 'choi@medilux.test');
    await expect(page.getByTestId('login-error')).toContainText('비활성화된 계정입니다');
  });
});
