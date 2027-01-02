import type { Page } from '@playwright/test';
import { brandLink, expect, OPERATOR_SESSION, openDevPanel, openUserMenu, pick, setDevCheckbox, softNavigate, test } from './fixtures';

// 6단계 운영자 콘솔(S-13, V1-901~905). 가상 운영자 서버(src/mocks/mockAdmin.ts) 기준 12곳·24대·검수 중단 2대.
// 시연 계정: oper@medilux.test(운영자), choi@medilux.test(약사), 비밀번호 공통 medilux123(테스트 값).

const heading = (page: Page) => page.getByRole('heading', { level: 1 });
const rows = (page: Page) => page.locator('.devices-table tbody tr.ant-table-row');
const refresh = (page: Page) => page.getByRole('button', { name: '새로고침' });

async function login(page: Page, email: string) {
  await page.getByLabel('이메일').fill(email);
  await page.getByLabel('비밀번호', { exact: true }).fill('medilux123');
  await page.getByRole('button', { name: '로그인', exact: true }).click();
}

async function openConsole(page: Page, url = '/admin') {
  await page.goto(url);
  await expect(page.getByTestId('admin-status')).toHaveText(/^\d{2}:\d{2}:\d{2} 기준/);
}

test.describe('로그인과 권한', () => {
  test.use({ signedIn: false });

  test('운영자는 약국 선택 없이 콘솔로 들어가고, 약국 화면 주소는 콘솔로 돌아온다', async ({ page }) => {
    await page.goto('/history');
    await login(page, 'oper@medilux.test');
    await expect(page).toHaveURL(/\/admin$/);
    await expect(heading(page)).toHaveText('운영자 콘솔');
    await expect(page.getByRole('navigation', { name: '주 메뉴' })).toHaveCount(0);
    await expect(page.getByTestId('topbar-unconfirmed')).toHaveCount(0);
    for (const url of ['/', '/live', '/accounts', '/select-pharmacy']) {
      await page.goto(url);
      await expect(page).toHaveURL(/\/admin$/);
    }
    await openUserMenu(page);
    await expect(page.getByTestId('user-menu-info')).toContainText('운영자 · 전체 약국');
    await expect(page.getByRole('menuitem')).toHaveText(['로그아웃']);
    await page.getByRole('menuitem', { name: '로그아웃' }).click();
    await expect(page).toHaveURL(/\/login$/);
  });

  test('로그인하면 열려던 장비 점검 화면으로 돌아온다', async ({ page }) => {
    await page.goto('/admin/devices/ph-lux-2');
    await expect(page).toHaveURL(/\/login$/);
    await login(page, 'oper@medilux.test');
    await expect(heading(page)).toHaveText('럭스약국 2호기 원격 점검');
  });

  test('약사가 주소로 들어오면 서버가 거부하고 다른 약국 정보를 보여 주지 않는다(403)', async ({ page }) => {
    await page.goto('/admin');
    await login(page, 'choi@medilux.test');
    await expect(heading(page)).toHaveText('운영자만 운영자 콘솔을 볼 수 있습니다');
    await expect(page.getByText('럭스약국')).toHaveCount(0);
    await expect(page.getByTestId('admin-topbar-check')).toHaveCount(0);
    await page.getByRole('link', { name: '장비 상태로' }).click();
    await expect(page).toHaveURL(/\/devices$/);
  });
});

test('관리약사도 콘솔을 볼 수 없다(403)', async ({ page }) => {
  await page.goto('/admin/devices/ph-lux-2');
  await expect(heading(page)).toHaveText('운영자만 운영자 콘솔을 볼 수 있습니다');
});

test('콘솔 주소로 들어온 약사가 상단의 AMPI를 누르면 실시간 검수로 간다', async ({ page }) => {
  await page.goto('/admin');
  await expect(heading(page)).toHaveText('운영자만 운영자 콘솔을 볼 수 있습니다');
  await brandLink(page).click();
  await expect(page).toHaveURL(/\/live$/);
});

test.describe('운영자의 AMPI', () => {
  test.use({ session: OPERATOR_SESSION });

  test('원격 점검에서 누르면 조건을 지운 콘솔 첫 화면으로 간다', async ({ page }) => {
    await openConsole(page, '/admin?status=check');
    await rows(page).first().getByRole('link').click();
    await expect(heading(page)).toContainText('원격 점검');
    await brandLink(page).click();
    await expect(page).toHaveURL(/\/admin$/);
    await expect(heading(page)).toHaveText('운영자 콘솔');
  });
});

test('콘솔에서 바꾼 장비 상태가 약국 화면에도 이어진다', async ({ page }) => {
  await page.goto('/live');
  await openUserMenu(page);
  await page.getByRole('menuitem', { name: '로그아웃' }).click();
  await login(page, 'oper@medilux.test');
  await expect(page.getByTestId('admin-topbar-check')).toHaveText('점검 필요 2대');
  await openDevPanel(page);
  await page.getByLabel('1호기 카메라', { exact: true }).selectOption({ label: '끊김' });
  await openUserMenu(page);
  await page.getByRole('menuitem', { name: '로그아웃' }).click();
  await login(page, 'choi@medilux.test');
  await expect(page.getByTestId('topbar-devices')).toContainText('1호기 검수 중단');
});

test.describe('운영자', () => {
  test.use({ session: OPERATOR_SESSION });

  test('전체 현황과 장비 목록: 점검 필요한 장비가 먼저(V1-901)', async ({ page }) => {
    await openConsole(page);
    await expect(page.getByTestId('admin-pharmacies')).toContainText('12곳');
    await expect(page.getByTestId('admin-devices')).toContainText('24대');
    await expect(page.getByTestId('admin-devices')).toContainText('연결 22 · 검수 중단 2 · 연결 대기 0');
    await expect(page.getByTestId('admin-check')).toContainText('2대');
    await expect(page.getByTestId('admin-topbar-check')).toHaveText('점검 필요 2대');
    await expect(rows(page)).toHaveCount(24);
    await expect(rows(page).nth(0)).toContainText('럭스약국');
    await expect(rows(page).nth(0)).toContainText('Edge PC 끊김 · 14:30:00부터 중단');
    await expect(rows(page).nth(1)).toContainText('한빛약국');
    await expect(rows(page).nth(1)).toContainText('서버 통신 끊김');
    await expect(rows(page).nth(2)).toContainText('소프트웨어 1.4.2');
  });

  test('약국·연결 상태로 거르고, 주소·새로고침·뒤로 가기·점검 화면 복귀에서 조건을 지킨다', async ({ page }) => {
    await openConsole(page);
    await pick(page, 'admin-filter-status', '점검 필요');
    await expect(page).toHaveURL(/\/admin\?status=check$/);
    await expect(page.getByTestId('admin-result')).toHaveText('전체 24대 중 2대');
    await pick(page, 'admin-filter-pharmacy', '럭스약국');
    await expect(page).toHaveURL(/\/admin\?pharmacy=ph-lux&status=check$/);
    await expect(rows(page)).toHaveCount(1);
    await page.reload();
    await expect(page.getByTestId('admin-result')).toHaveText('전체 24대 중 1대');
    await page.getByRole('link', { name: '럭스약국 2호기 점검 열기' }).click();
    await expect(heading(page)).toHaveText('럭스약국 2호기 원격 점검');
    await page.getByRole('link', { name: '운영자 콘솔' }).click();
    await expect(page).toHaveURL(/\/admin\?pharmacy=ph-lux&status=check$/);
    await pick(page, 'admin-filter-status', '연결 대기');
    await expect(page.getByText('조건에 맞는 장비가 없습니다.')).toBeVisible();
    await page.goBack();
    await expect(rows(page)).toHaveCount(1);
  });

  test('모르는 조건은 전체로 본다', async ({ page }) => {
    await openConsole(page, '/admin?pharmacy=none&status=toString');
    await expect(rows(page)).toHaveCount(24);
  });

  test('원격 점검은 상태만 보여 주고 조작은 비활성(V1-902)', async ({ page }) => {
    await openConsole(page, '/admin/devices/ph-hanbit-1');
    await expect(page).toHaveTitle(/한빛약국 1호기 원격 점검/);
    await expect(page.getByTestId('admin-device-reason')).toHaveText('서버 통신 끊김 · 2026. 11. 24. 17:20:00부터 중단');
    await expect(page.getByTestId('admin-components')).toContainText('서버 통신끊김');
    await expect(page.getByTestId('admin-versions')).toContainText('pouch-count 2026.11');
    await expect(page.getByRole('button', { name: '원격 점검 시작' })).toBeDisabled();
    await expect(page.locator('#admin-remote-note')).toContainText('지금은 상태만 확인할 수 있습니다');
  });

  test('배포와 판정 데이터는 비활성이고 이유를 보여 준다(V1-903~905)', async ({ page }) => {
    await openConsole(page);
    for (const [name, note] of [['모델 배포', 'admin-deploy-note'], ['소프트웨어 배포', 'admin-deploy-note'], ['판정 데이터 열람', 'admin-data-note'], ['학습용 데이터 추출', 'admin-data-note']]) {
      const button = page.getByRole('button', { name });
      await expect(button).toBeDisabled();
      await expect(button).toHaveAttribute('aria-describedby', note);
    }
    await expect(page.locator('#admin-deploy-note')).toBeVisible();
    await expect(page.locator('#admin-data-note')).toBeVisible();
  });

  test('새로고침하면 약국 장비의 바뀐 상태가 들어온다', async ({ page }) => {
    await openConsole(page, '/admin?pharmacy=ph-medi');
    await openDevPanel(page);
    await page.getByLabel('1호기 카메라', { exact: true }).selectOption({ label: '끊김' });
    await setDevCheckbox(page, '2호기 마스킹 실패', true);
    await expect(page.getByTestId('admin-device-device-1')).toHaveText('정상'); // 새로고침 전에는 그대로
    await refresh(page).click();
    await expect(page.getByTestId('admin-device-device-1')).toContainText(/검수 중단카메라 끊김 · \d{2}:\d{2}:\d{2}부터 중단/);
    await expect(page.getByTestId('admin-device-device-2')).toContainText('점검 필요마스킹 미작동');
    await expect(page.getByTestId('admin-topbar-check')).toHaveText('점검 필요 4대');
    await expect(refresh(page)).toBeFocused();
  });

  test('새로고침이 실패하면 마지막 값을 기준 시각과 함께 남기고, 다시 시도할 수 있다', async ({ page }) => {
    await openConsole(page);
    await setDevCheckbox(page, '전체 약국 장비 요청을 서버 오류로 실패시키기', true);
    await refresh(page).click();
    await expect(page.getByTestId('admin-stale')).toContainText(/장비 상태를 새로 불러오지 못했습니다.*\d{2}:\d{2}:\d{2} 기준입니다/);
    await expect(rows(page)).toHaveCount(24);
    await setDevCheckbox(page, '전체 약국 장비 요청을 서버 오류로 실패시키기', false);
    await refresh(page).click();
    await expect(page.getByTestId('admin-stale')).toHaveCount(0);
  });

  test('오프라인이면 연결 확인 문구를 보여 준다', async ({ page, context }) => {
    await openConsole(page);
    await context.setOffline(true);
    await expect(page.locator('.connection-banner')).toContainText('장비 상태를 새로 불러올 수 없습니다');
    await expect(page.locator('.connection-banner')).not.toContainText(/판정|기준/); // 기준 시각은 화면의 조회 시각만 쓴다
    await refresh(page).click();
    await expect(page.getByTestId('admin-stale')).toContainText('네트워크 연결을 확인한 뒤 다시 시도하세요.');
    await context.setOffline(false);
  });

  test('세션이 만료되면 다시 로그인한 뒤 보던 조건으로 돌아온다(401)', async ({ page }) => {
    await openConsole(page, '/admin?status=check');
    await openDevPanel(page);
    await page.getByRole('button', { name: '서버 세션 만료(다음 요청부터 401)' }).click();
    await refresh(page).click();
    await page.getByRole('dialog', { name: '로그인이 만료됐습니다' }).getByRole('button', { name: '다시 로그인' }).click();
    await login(page, 'oper@medilux.test');
    await expect(page).toHaveURL(/\/admin\?status=check$/);
    await expect(rows(page)).toHaveCount(2);
  });

  test('없는 장비와 없는 주소는 콘솔로 돌아가는 안내', async ({ page }) => {
    await openConsole(page, '/admin/devices/none');
    await expect(heading(page)).toHaveText('장비를 찾을 수 없습니다');
    await softNavigate(page, '/admin/none');
    await expect(heading(page)).toHaveText('화면을 찾을 수 없습니다');
    await page.getByRole('link', { name: '운영자 콘솔로' }).click();
    await expect(page).toHaveURL(/\/admin$/);
  });
});
