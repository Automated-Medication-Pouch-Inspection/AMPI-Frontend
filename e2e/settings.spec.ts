import type { Page } from '@playwright/test';
import { expect, openDevPanel, setDevCheckbox, softNavigate, test, waitLoaded } from './fixtures';

// 5-1단계: 설정 메뉴, 알림 및 개인정보(S-10, V1-801~803), 구독 및 라이선스(S-12, V1-804~806).

const heading = (page: Page) => page.getByRole('heading', { level: 1 });
const soundSwitch = (page: Page) => page.locator('#main-content').getByRole('switch', { name: '알림음' });
const popupSwitch = (page: Page) => page.getByRole('switch', { name: '팝업 알림' });
const alertPopup = (page: Page) => page.getByTestId('alert-popup');

async function openSettings(page: Page) {
  await page.getByTestId('user-menu').click();
  await page.getByRole('menuitem', { name: '설정' }).click();
  await expect(heading(page)).toHaveText('알림 및 개인정보');
  await expect(page.getByTestId('user-menu-info')).toBeHidden();
}

async function capture(page: Page, name = '1호기 촬영: 이상 가능성') {
  await openDevPanel(page);
  await page.getByRole('button', { name }).click();
}

async function unconfirmedCount(page: Page) {
  return Number(await page.getByTestId('topbar-unconfirmed').locator('b').textContent());
}

async function loginAsPharmacist(page: Page) {
  await page.goto('/login');
  await page.getByLabel('이메일').fill('choi@medilux.test');
  await page.getByLabel('비밀번호', { exact: true }).fill('medilux123');
  await page.getByRole('button', { name: '로그인', exact: true }).click();
  await expect(page).toHaveURL(/\/live$/);
}

test.describe('5-1단계 설정 메뉴', () => {
  test('사용자 메뉴에서 들어가고, 메뉴를 옮겨도 처음 화면의 필터 그대로 돌아간다', async ({ page }) => {
    await page.goto('/history?period=7d&device=device-1&page=2');
    await waitLoaded(page);
    await openSettings(page);
    await expect(page).toHaveURL(/\/settings\/notifications$/);
    await expect(page).toHaveTitle(/알림 및 개인정보/);
    const menu = page.getByRole('navigation', { name: '설정 메뉴' });
    await menu.getByRole('link', { name: '구독 및 라이선스' }).click();
    await expect(heading(page)).toHaveText('구독 및 라이선스');
    await expect(menu.getByRole('link', { name: '구독 및 라이선스' })).toHaveAttribute('aria-current', 'page');
    // 설정 안에서 사용자 메뉴로 다시 들어와도 처음 화면을 기억한다.
    await openSettings(page);
    await page.getByRole('link', { name: '이전 화면으로' }).click();
    await expect(page).toHaveURL(/\/history\?period=7d&device=device-1&page=2$/);
  });

  test('판정 화면에서 열었다가 돌아가면 판정 화면의 복귀 위치도 유지된다', async ({ page }) => {
    await page.goto('/history?period=7d');
    await waitLoaded(page);
    await page.locator('a.table-link').first().click();
    await expect(page.getByRole('link', { name: '검수 이력으로' })).toBeVisible();
    await openSettings(page);
    await page.getByRole('link', { name: '이전 화면으로' }).click();
    await expect(page).toHaveURL(/\/inspections\//);
    await expect(page.getByRole('link', { name: '검수 이력으로' })).toBeVisible();
  });

  test('주소로 바로 들어오면 실시간 검수로 돌아간다', async ({ page }) => {
    await page.goto('/settings');
    await expect(page).toHaveURL(/\/settings\/notifications$/);
    await page.getByRole('link', { name: '실시간 검수로' }).click();
    await expect(page).toHaveURL(/\/live$/);
  });
});

test.describe('5-1단계 알림 및 개인정보(S-10)', () => {
  test('알림음은 상단바와 같은 값이고 새로고침해도 유지된다(V1-801)', async ({ page }) => {
    await page.goto('/settings/notifications');
    const topbar = page.getByRole('banner').getByRole('switch', { name: '알림음' });
    await expect(soundSwitch(page)).toBeChecked();
    await soundSwitch(page).click();
    await expect(topbar).toHaveAttribute('aria-checked', 'false');
    await topbar.click();
    await expect(soundSwitch(page)).toBeChecked();
    await soundSwitch(page).click();
    await page.reload();
    await expect(soundSwitch(page)).not.toBeChecked();
  });

  test('알림음 들어보기는 알림음이 꺼져 있어도 재생한다', async ({ page }) => {
    await page.goto('/settings/notifications');
    await soundSwitch(page).click();
    await openDevPanel(page);
    await page.getByRole('button', { name: '알림음 들어보기' }).click();
    await expect(page.getByTestId('sound-plays')).toHaveText('1');
    await expect(soundSwitch(page)).not.toBeChecked();
  });

  test('팝업을 끄면 팝업 없이 소리·미확인 건수만 남고, 모든 화면에 꺼짐을 표시한다(V1-801)', async ({ page }) => {
    await page.goto('/settings/notifications');
    await expect(page.getByTestId('topbar-popup-off')).toHaveCount(0);
    await popupSwitch(page).click();
    await expect(page.getByTestId('alert-settings-note')).toContainText('소리만 나고 팝업은 뜨지 않습니다');

    const before = await unconfirmedCount(page);
    await capture(page);
    await expect(page.getByTestId('topbar-unconfirmed')).toContainText(`${before + 1}`);
    await expect(page.getByTestId('sound-plays')).toHaveText('1');
    await expect(alertPopup(page)).toHaveCount(0);

    // 다른 화면에서도 꺼짐 표시가 보이고, 누르면 설정으로 온다. 미확인 목록에는 남아 있다.
    await page.getByRole('link', { name: '실시간 검수', exact: true }).click();
    await expect(page.getByTestId('list-unconfirmed')).toHaveText(`${before + 1}`);
    await page.getByTestId('topbar-popup-off').click();

    // 다시 켜면 꺼진 동안의 알림은 뜨지 않고, 새 촬영부터 뜬다.
    await popupSwitch(page).click();
    await expect(page.getByTestId('topbar-popup-off')).toHaveCount(0);
    await expect(alertPopup(page)).toHaveCount(0);
    await capture(page);
    await expect(alertPopup(page)).toContainText('확인이 필요한 약포지가 촬영됐습니다');
  });

  test('팝업을 끄면 떠 있던 팝업이 닫히고, 설정은 새로고침해도 유지된다', async ({ page }) => {
    await page.goto('/settings/notifications');
    await capture(page);
    await expect(alertPopup(page)).toBeVisible();
    await popupSwitch(page).click();
    await expect(alertPopup(page)).toHaveCount(0);
    await page.reload();
    await expect(popupSwitch(page)).not.toBeChecked();
    await expect(page.getByTestId('topbar-popup-off')).toBeVisible();
  });

  test('저장하지 않은 판정이 있으면 상단바 꺼짐 표시로 이동하기 전에 확인한다', async ({ page }) => {
    await page.goto('/settings/notifications');
    await popupSwitch(page).click();
    await page.getByRole('link', { name: '실시간 검수', exact: true }).click();
    await page.getByRole('link', { name: /약포지 확인$/ }).first().click();
    await page.locator('.decision-options').getByText('AI 오검출').click();
    await page.getByTestId('topbar-popup-off').click();
    await expect(page.getByRole('dialog')).toContainText('저장하지 않은 판정이 있습니다');
    await page.getByRole('button', { name: '저장하지 않고 이동' }).click();
    await expect(heading(page)).toHaveText('알림 및 개인정보');
  });

  test('다른 탭에서 바꾼 알림 설정을 바로 따라간다', async ({ page, context }) => {
    await page.goto('/settings/notifications');
    const other = await context.newPage();
    await other.goto('/login');
    await other.evaluate(() => { localStorage.setItem('medilux.alertPopup', 'off'); });
    await expect(page.getByTestId('topbar-popup-off')).toBeVisible();
    await other.evaluate(() => { localStorage.setItem('medilux.alertPopup', 'on'); });
    await expect(page.getByTestId('topbar-popup-off')).toHaveCount(0);
  });

  test('소리와 팝업을 모두 끄면 더 강하게 안내한다', async ({ page }) => {
    await page.goto('/settings/notifications');
    await popupSwitch(page).click();
    await soundSwitch(page).click();
    await expect(page.getByTestId('alert-settings-note')).toContainText('소리와 팝업이 모두 꺼져 있어');
  });

  test('보관 기간은 읽기 전용: 정책 확정 전 문구와 받은 값(V1-802)', async ({ page }) => {
    await page.goto('/settings/notifications');
    await expect(page.getByTestId('retention-value')).toHaveText('정책 확정 후 제공');
    const section = page.getByRole('region', { name: '이미지 보관 기간' });
    await expect(section.locator('input, select, button')).toHaveCount(0);
    await setDevCheckbox(page, '보관 기간을 90일로 받기(화면 확인용 값)', true);
    await softNavigate(page, '/live');
    await softNavigate(page, '/settings/notifications');
    await expect(page.getByTestId('retention-value')).toHaveText('90일');
  });

  test('보관 기간 요청이 실패해도 알림·마스킹은 쓸 수 있고, 다시 시도할 수 있다', async ({ page }) => {
    await page.goto('/live');
    await setDevCheckbox(page, '보관 기간 요청을 서버 오류로 실패시키기', true);
    await softNavigate(page, '/settings/notifications');
    const error = page.getByTestId('retention-error');
    await expect(error).toContainText('보관 기간을 불러오지 못했습니다');
    await expect(popupSwitch(page)).toBeEnabled();
    await expect(page.getByTestId('masking-summary')).toHaveText('모든 장비 작동');
    await setDevCheckbox(page, '보관 기간 요청을 서버 오류로 실패시키기', false);
    await error.getByRole('button', { name: '다시 시도' }).click();
    await expect(page.getByTestId('retention-value')).toHaveText('정책 확정 후 제공');
  });

  test('마스킹 상태가 실시간으로 바뀐다(V1-803)', async ({ page }) => {
    await page.goto('/settings/notifications');
    await expect(page.getByTestId('masking-device-1')).toContainText('작동');
    await setDevCheckbox(page, '1호기 마스킹 실패', true);
    await expect(page.getByTestId('masking-summary')).toHaveText('1대 확인 필요');
    await expect(page.getByTestId('masking-device-1')).toContainText('미작동');
    await expect(page.getByTestId('masking-device-2')).not.toContainText('미작동');
    await page.getByTestId('masking-device-1').getByRole('link').click();
    await expect(page).toHaveURL(/\/devices\/device-1$/);
  });
});

test.describe('5-1단계 구독 및 라이선스(S-12)', () => {
  async function openWithExpiry(page: Page, label: string) {
    await page.goto('/live');
    await openDevPanel(page);
    await page.getByLabel('라이선스 만료일').selectOption({ label });
    await softNavigate(page, '/settings/subscription');
  }
  const status = (page: Page) => page.getByTestId('license-status');
  const list = (page: Page) => page.getByTestId('subscription-list');

  test('요금제 미정·등록 장비 수·만료일을 읽기 전용으로 보여 준다(V1-804~806)', async ({ page }) => {
    await page.goto('/settings/subscription');
    await expect(status(page)).toHaveText('이용 중');
    await expect(list(page)).toContainText('2대');
    await expect(list(page)).toContainText('2026. 12. 31. · 36일 남음');
    await expect(page.getByTestId('plan-unknown')).toBeVisible();
    await expect(page.getByTestId('license-notice')).toHaveCount(0);
    await expect(page.getByRole('region', { name: '구독 현황' }).locator('input, select, button')).toHaveCount(0);
  });

  test('요금제 이름을 받으면 이름을 보여 주고 미정 안내를 뺀다', async ({ page }) => {
    await page.goto('/live');
    await setDevCheckbox(page, '요금제 이름을 Standard로 받기(화면 확인용 값)', true);
    await softNavigate(page, '/settings/subscription');
    await expect(list(page)).toContainText('Standard');
    await expect(page.getByTestId('plan-unknown')).toHaveCount(0);
  });

  for (const [label, tag, text, notice] of [
    ['30일 남음', '곧 만료', '30일 남음', '라이선스가 30일 뒤 만료됩니다'],
    ['오늘까지', '곧 만료', '오늘까지', '라이선스가 오늘 만료됩니다'],
    ['1일 지남', '만료', '1일 지남', '라이선스가 만료됐습니다'],
  ]) {
    test(`만료 안내: ${label}`, async ({ page }) => {
      await openWithExpiry(page, label);
      await expect(status(page)).toHaveText(tag);
      await expect(list(page)).toContainText(text);
      await expect(page.getByTestId('license-notice')).toContainText(notice);
    });
  }

  test('만료일을 받지 못하면 이용 중이라고 하지 않는다', async ({ page }) => {
    await openWithExpiry(page, '정보 없음');
    await expect(status(page)).toHaveText('확인 필요');
  });

  test('요청 실패 후 다시 시도', async ({ page }) => {
    await page.goto('/live');
    await setDevCheckbox(page, '구독 요청을 서버 오류로 실패시키기', true);
    await softNavigate(page, '/settings/subscription');
    const error = page.getByTestId('subscription-error');
    await expect(error).toContainText('구독 정보를 불러오지 못했습니다');
    await setDevCheckbox(page, '구독 요청을 서버 오류로 실패시키기', false);
    await error.getByRole('button', { name: '다시 시도' }).click();
    await expect(list(page)).toContainText('2대');
  });

  test('세션이 만료되면 다시 로그인 창이 뜬다(401)', async ({ page }) => {
    await page.goto('/live');
    await openDevPanel(page);
    await page.getByRole('button', { name: '서버 세션 만료(다음 요청부터 401)' }).click();
    await softNavigate(page, '/settings/subscription');
    await expect(page.getByRole('dialog', { name: '로그인이 만료됐습니다' })).toBeVisible();
  });

  test.describe('약사', () => {
    test.use({ signedIn: false });

    test('설정은 쓸 수 있고, 구독은 메뉴에 없으며 주소로 들어가면 403 안내(D-013)', async ({ page }) => {
      await loginAsPharmacist(page);
      await openSettings(page);
      await expect(popupSwitch(page)).toBeEnabled();
      await expect(page.getByTestId('retention-value')).toHaveText('정책 확정 후 제공');
      await expect(page.getByRole('link', { name: '구독 및 라이선스' })).toHaveCount(0);
      await softNavigate(page, '/settings/subscription');
      await expect(heading(page)).toHaveText('관리약사만 구독 정보를 볼 수 있습니다');
      await expect(page.getByTestId('subscription-list')).toHaveCount(0);
      await page.getByRole('link', { name: '알림 및 개인정보로' }).click();
      await expect(heading(page)).toHaveText('알림 및 개인정보');
    });
  });
});
