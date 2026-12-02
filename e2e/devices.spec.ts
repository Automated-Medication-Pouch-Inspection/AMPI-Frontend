import type { Page } from '@playwright/test';
import { expect, openDevPanel, setDevCheckbox, softNavigate, test } from './fixtures';

// 4-4단계: 장비 상태(S-06, V1-201~207). 상태는 가상 실시간 이벤트(개발용 패널), 버전·마지막 촬영은 가상 장비 정보 서버에서 받는다.

async function setComponent(page: Page, label: string, value: string) {
  await openDevPanel(page);
  await page.getByLabel(label, { exact: true }).selectOption({ label: value });
}

const row = (page: Page, id: string) => page.locator('.devices-table tr').filter({ has: page.getByTestId(`device-link-${id}`) });

test.describe('4-4단계 장비 상태(S-06)', () => {
  test('상단 탭으로 들어가 장비 목록·구성 요소·버전·마지막 촬영을 본다', async ({ page }) => {
    await page.goto('/live');
    await page.getByRole('navigation', { name: '주 메뉴' }).getByRole('link', { name: '장비 상태' }).click();
    await expect(page).toHaveURL(/\/devices$/);
    await expect(page.getByRole('link', { name: '장비 상태' })).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('장비 상태');
    await expect(page.getByTestId('device-list-summary')).toHaveText('전체 2대 · 연결 2 · 검수 중단 0 · 연결 대기 0');

    const first = row(page, 'device-1');
    await expect(first).toContainText('일반 조제');
    await expect(first).toContainText('검수 중');
    await expect(first).toContainText('검수 가능');
    await expect(first.getByText('정상')).toHaveCount(3); // 카메라·Edge PC·서버 통신
    await expect(first).toContainText('작동'); // 마스킹
    await expect(page.getByTestId('device-last-device-1')).toContainText('14:32:12 · #0144');
    await expect(first).toContainText('소프트웨어 1.4.2');
    await expect(first).toContainText('AI 모델 pouch-count 2026.11');
  });

  test('장비 추가는 장비 연동 전이라 비활성이고 이유를 보여 준다', async ({ page }) => {
    await page.goto('/devices');
    const add = page.getByRole('button', { name: '장비 추가' });
    await expect(add).toBeDisabled();
    await expect(add).toHaveAttribute('aria-describedby', 'add-device-note');
    await expect(page.locator('#add-device-note')).toHaveText('장비 등록은 장비 연동 후 제공');
  });

  test('상단바 장비 요약을 누르면 장비 상태로 간다', async ({ page }) => {
    await page.goto('/history');
    await page.getByTestId('topbar-devices').click();
    await expect(page).toHaveURL(/\/devices$/);
  });

  test('구성 요소가 하나라도 끊기면 검수 불가로 바뀌고, 복구되면 돌아온다(V1-203)', async ({ page }) => {
    await page.goto('/devices');
    await setComponent(page, '2호기 서버 통신', '끊김');
    const status = page.getByTestId('device-status-device-2');
    await expect(status).toContainText('검수 중단');
    await expect(status).toContainText(/서버 통신 연결 끊김 · \d{2}:\d{2}:\d{2}부터 · 이 장비는 검수할 수 없습니다/);
    await expect(row(page, 'device-2')).toHaveClass(/row-offline/);
    await expect(page.getByTestId('device-list-summary')).toHaveText('전체 2대 · 연결 1 · 검수 중단 1 · 연결 대기 0');
    await expect(page.getByTestId('device-status-device-1')).toContainText('검수 가능'); // 다른 장비는 그대로

    await setComponent(page, '2호기 서버 통신', '정상');
    await expect(status).toContainText('검수 가능');
    await expect(row(page, 'device-2')).not.toHaveClass(/row-offline/);
  });

  test('주의·연결 대기 표시', async ({ page }) => {
    await page.goto('/devices');
    await setComponent(page, '1호기 카메라', '주의');
    await expect(row(page, 'device-1')).toContainText('주의');
    await expect(page.getByTestId('device-status-device-1')).toContainText('검수 가능'); // 주의는 검수를 막지 않는다
    await setComponent(page, '2호기 Edge PC', '연결 대기');
    await expect(page.getByTestId('device-status-device-2')).toContainText('연결 대기 · 연결되기 전까지 검수 결과가 들어오지 않습니다');
  });

  test('마스킹이 작동하지 않으면 가장 강한 경고를 보여 준다(V1-207)', async ({ page }) => {
    await page.goto('/devices');
    await expect(page.getByTestId('masking-alert')).toHaveCount(0);
    await setDevCheckbox(page, '1호기 마스킹 실패', true);
    const alert = page.getByTestId('masking-alert');
    await expect(alert).toHaveAttribute('role', 'alert');
    await expect(alert).toContainText('1호기 개인정보 마스킹이 작동하지 않습니다. 이 장비의 약포지 이미지는 표시하지 않습니다.');
    await expect(row(page, 'device-1')).toContainText('미작동');
    await setDevCheckbox(page, '1호기 마스킹 실패', false);
    await expect(alert).toHaveCount(0);
  });

  test('새 촬영이 들어오면 마지막 촬영이 바뀐다(V1-205)', async ({ page }) => {
    await page.goto('/devices');
    await expect(page.getByTestId('device-last-device-1')).toContainText('#0144');
    await openDevPanel(page);
    await page.getByRole('button', { name: '1호기 촬영: 개수 일치' }).click();
    await expect(page.getByTestId('device-last-device-1')).toContainText('#0145');
  });

  test('장비 상세: 구성 요소 설명·작동 정보·버전, 실시간 반영, 검수 이력으로 이동', async ({ page }) => {
    await page.goto('/devices');
    await page.getByTestId('device-link-device-1').click();
    await expect(page).toHaveURL(/\/devices\/device-1$/);
    await expect(page).toHaveTitle(/1호기 장비 상태/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('1호기');
    await expect(page.getByRole('link', { name: '장비 상태' })).toHaveAttribute('aria-current', 'page');
    await expect(page.getByTestId('device-availability')).toHaveText('검수 가능 · 카메라 켜짐 · 연속 판독');
    await expect(page.getByTestId('detail-last-capture')).toContainText('#0144');
    await expect(page.getByTestId('version-list')).toContainText('1.4.2');
    await expect(page.getByTestId('version-list')).toContainText('pouch-count 2026.11');
    await expect(page.getByTestId('detail-masking')).toContainText('작동');

    await setComponent(page, '1호기 Edge PC', '끊김');
    await expect(page.getByTestId('device-availability')).toContainText('Edge PC 연결 끊김');
    await expect(page.getByTestId('component-edge')).toContainText('Edge PC 연결이 끊겨 이 장비는 검수할 수 없습니다.');
    await expect(page.getByTestId('component-camera')).toContainText('정상');

    await page.getByRole('link', { name: '오늘 검수 이력 보기' }).click();
    await expect(page).toHaveURL(/\/history\?device=device-1$/);
  });

  test('장비 정보 요청이 실패해도 상태는 보이고, 다시 시도할 수 있다', async ({ page }) => {
    await page.goto('/live');
    await setDevCheckbox(page, '장비 정보 요청을 서버 오류로 실패시키기', true);
    await softNavigate(page, '/devices');
    const error = page.getByTestId('device-info-error');
    await expect(error).toContainText('버전·마지막 촬영 정보를 불러오지 못했습니다');
    await expect(page.getByTestId('device-status-device-1')).toContainText('검수 가능');
    await expect(row(page, 'device-1')).not.toContainText('소프트웨어');

    await setDevCheckbox(page, '장비 정보 요청을 서버 오류로 실패시키기', false);
    await error.getByRole('button', { name: '다시 시도' }).click();
    await expect(error).toHaveCount(0);
    await expect(row(page, 'device-1')).toContainText('소프트웨어 1.4.2');
  });

  test('없는 장비 주소는 찾을 수 없음 안내', async ({ page }) => {
    await page.goto('/devices/device-9');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('장비를 찾을 수 없습니다');
    await page.getByRole('link', { name: '장비 목록으로' }).click();
    await expect(page).toHaveURL(/\/devices$/);
  });

  test.describe('약사', () => {
    test.use({ signedIn: false });

    test('약사도 장비 상태를 볼 수 있다', async ({ page }) => {
      await page.goto('/login');
      await page.getByLabel('이메일').fill('choi@medilux.test');
      await page.getByLabel('비밀번호', { exact: true }).fill('medilux123');
      await page.getByRole('button', { name: '로그인', exact: true }).click();
      await expect(page).toHaveURL(/\/live$/);
      await page.getByRole('link', { name: '장비 상태' }).click();
      await expect(row(page, 'device-2')).toContainText('소프트웨어 1.4.2');
    });
  });
});
