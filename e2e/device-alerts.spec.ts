import type { Page } from '@playwright/test';
import { chooseDecision, expect, openDevPanel, setDevCheckbox, softNavigate, test } from './fixtures';

// 3단계: 장비·장애 상태와 이상 알림(docs/plan-s03-s05.md §7, V1-201~207, 303, 309~312, 602, 605~608).
// 가상 이벤트 소스(mockRealtime)를 개발용 패널로 조작한다. 이벤트는 기본 300ms 뒤에 화면에 반영된다.

const badge = (page: Page) => page.getByTestId('topbar-unconfirmed');
const popup = (page: Page) => page.getByTestId('alert-popup');
const browserBanner = (page: Page) => page.locator('.connection-banner');

async function capture(page: Page, device: '1호기' | '2호기', kind: '개수 일치' | '이상 가능성' | '판독 불가') {
  await openDevPanel(page);
  await page.getByRole('button', { name: `${device} 촬영: ${kind}` }).click();
}

async function setSelect(page: Page, label: string, value: string) {
  await openDevPanel(page);
  await page.getByLabel(label, { exact: true }).selectOption({ label: value });
}

test.describe('3단계 장비·장애 상태', () => {
  test('장비 끊김과 브라우저 끊김은 다른 위치·문구로 표시', async ({ page, context }) => {
    await page.goto('/live');
    await setSelect(page, '2호기 서버 통신', '끊김');

    const deviceBanner = page.getByTestId('device-outage-device-2');
    await expect(deviceBanner).toContainText('2호기 검수가 중단됐습니다');
    await expect(deviceBanner).toContainText('서버 통신 연결 끊김');
    await expect(page.locator('main').getByTestId('device-outage-device-2')).toHaveCount(1); // 본문 안
    await expect(browserBanner(page)).toHaveCount(0);
    await expect(page.getByTestId('topbar-devices')).toContainText('장비 1/2 연결 · 2호기 검수 중단');
    await expect(page.getByTestId('components-device-2')).toContainText('서버 통신 끊김');

    await context.setOffline(true);
    await expect(browserBanner(page)).toContainText('이 브라우저의 네트워크 연결이 끊겼습니다');
    await expect(page.locator('main .connection-banner')).toHaveCount(0); // 본문 밖(화면 맨 위)
    await expect(deviceBanner).toBeVisible(); // 장비 안내는 그대로 따로 남는다
    await expect(page.getByTestId('capture-status')).toContainText('실시간 갱신 중단 · 이 브라우저의 네트워크 연결 끊김');
    await context.setOffline(false);
    await expect(browserBanner(page)).toHaveCount(0);
  });

  test('마지막 성공 데이터: 시각과 중단 상태를 함께 표시', async ({ page }) => {
    await page.goto('/live');
    await setDevCheckbox(page, '2호기 장비 오프라인', true);
    await page.getByTestId('device-card-device-2').click();
    await expect(page.getByTestId('capture-status')).toContainText(/검수 중단 · \d{2}:\d{2}:\d{2} 서버 통신 연결 끊김부터 갱신 중단/);
    await expect(page.getByTestId('capture-meta')).toContainText(/마지막 성공 · #0127 · 14:30:24 촬영/);
    await expect(page.getByTestId('device-card-device-2')).toContainText('마지막 성공 #0127');
  });

  test('복구: 중단 구간 안내, 안내 닫기', async ({ page }) => {
    await page.goto('/live');
    await setSelect(page, '2호기 카메라', '끊김');
    await expect(page.getByTestId('device-outage-device-2')).toBeVisible();
    await setSelect(page, '2호기 카메라', '정상');
    const recovered = page.getByTestId('device-recovered-device-2');
    await expect(recovered).toContainText('2호기 연결이 복구됐습니다');
    await expect(recovered).toContainText(/중단 구간 .+카메라 끊김.+미검수 약포지를 확인하세요/);
    await expect(page.getByTestId('device-outage-device-2')).toHaveCount(0);
    await recovered.getByRole('button', { name: '2호기 복구 안내 닫기' }).click();
    await expect(recovered).toHaveCount(0);
  });

  test('팀 결정 12 임시값: 수동 일시정지 중 복구되면 일시정지 유지', async ({ page }) => {
    await page.goto('/live');
    await setSelect(page, '1호기 세션', '일시정지');
    await expect(page.getByTestId('device-card-device-1')).toContainText('현재 검수를 일시정지했습니다');
    await setSelect(page, '1호기 Edge PC', '끊김');
    await expect(page.getByTestId('device-outage-device-1')).toBeVisible();
    await setSelect(page, '1호기 Edge PC', '정상');
    await expect(page.getByTestId('device-recovered-device-1')).toContainText('수동 일시정지 상태는 그대로 유지합니다');
    await expect(page.getByTestId('device-card-device-1')).toContainText('일시정지');
    // 일시정지 장비는 촬영하지 않는다.
    await capture(page, '1호기', '이상 가능성');
    await page.waitForTimeout(600);
    await expect(popup(page)).toHaveCount(0);
  });

  test('세션 상태: 촬영 대기·판정 보류·판독 불가', async ({ page }) => {
    await page.goto('/live');
    const card = page.getByTestId('device-card-device-1');
    await setSelect(page, '1호기 세션', '촬영 대기');
    await expect(card).toContainText('촬영 대기');
    await expect(card).toContainText('세션 #0029');
    await expect(page.locator('.image-placeholder')).toContainText('새 세션 #0029 · 첫 약포지를 기다리고 있습니다');
    await expect(page.locator('.image-placeholder')).toContainText('이전 세션 마지막 촬영 #0144');

    await setSelect(page, '1호기 세션', '판정 보류');
    await expect(card).toContainText('기준 패턴 미설정');
    await expect(card).toContainText('기준 패턴 확인이 필요합니다');

    await setSelect(page, '1호기 세션', '판독 불가');
    await expect(page.getByTestId('capture-status')).toContainText('AI가 최근 약포지를 판독하지 못하고 있습니다');
    await expect(page.getByTestId('topbar-devices')).toContainText('1호기 확인 필요');
  });

  test('구성 요소 주의·연결 대기', async ({ page }) => {
    await page.goto('/live');
    await setSelect(page, '1호기 카메라', '주의');
    await expect(page.getByTestId('components-device-1')).toContainText('카메라 주의');
    await expect(page.getByTestId('topbar-devices')).toContainText('장비 2/2 연결 · 1호기 카메라 주의');
    await setSelect(page, '2호기 Edge PC', '연결 대기');
    await expect(page.getByTestId('device-card-device-2')).toContainText('연결 대기');
    await expect(page.getByTestId('topbar-devices')).toContainText('장비 1/2 연결 · 2호기 연결 대기');
    await expect(page.getByTestId('device-banners')).toBeEmpty(); // 연결 대기는 중단 안내가 아니다
  });
});

test.describe('3단계 이상 알림', () => {
  test('알림 닫기: 팝업만 닫히고 미확인 수는 그대로', async ({ page }) => {
    await page.goto('/live');
    await expect(badge(page)).toHaveAttribute('aria-label', '미확인 3건');
    await capture(page, '1호기', '이상 가능성');
    await expect(popup(page)).toContainText('1호기 · #0145');
    await expect(badge(page)).toHaveAttribute('aria-label', '미확인 4건');
    await popup(page).getByRole('button', { name: '닫기' }).click();
    await expect(popup(page)).toHaveCount(0);
    await expect(badge(page)).toHaveAttribute('aria-label', '미확인 4건');
    await expect(page.getByTestId('list-unconfirmed')).toHaveText('4');
  });

  test('알림 확인: 해당 ID의 S-04, 알림을 연 화면으로 복귀', async ({ page }) => {
    await page.goto('/history');
    await capture(page, '2호기', '이상 가능성');
    await expect(popup(page)).toContainText('2호기 · #0128');
    await expect(popup(page).locator('img')).toHaveCount(1); // 마스킹 정상이면 썸네일
    await popup(page).getByRole('button', { name: '약포지 확인' }).click();
    await expect(page).toHaveURL(/\/inspections\/LIVE-0001$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('2호기 · #0128 약포지 판정');
    await expect(page.getByRole('link', { name: '← 이전 화면으로' })).toHaveAttribute('href', '/history');
    await expect(popup(page)).toHaveCount(0);
    await expect(badge(page)).toHaveAttribute('aria-label', '미확인 4건');
  });

  test('마스킹 실패: 알림 썸네일 <img> 없음, 문자 알림은 표시', async ({ page }) => {
    await page.goto('/live');
    await setDevCheckbox(page, '2호기 장비 마스킹 실패', true);
    await capture(page, '2호기', '이상 가능성');
    await expect(popup(page)).toContainText('2호기 · #0128');
    await expect(popup(page).getByTestId('alert-no-image')).toHaveText('개인정보 보호를 위해 이미지를 표시하지 않습니다.');
    await expect(popup(page).locator('img')).toHaveCount(0);
  });

  test('여러 건은 건수로 묶음, 확인하면 S-03 미확인 목록(팀 결정 17 임시값)', async ({ page }) => {
    await page.goto('/history');
    await openDevPanel(page);
    await page.getByRole('button', { name: '이상 3건 연속 촬영' }).click();
    await expect(popup(page)).toContainText('새로 확인할 약포지가 3건 있습니다');
    await expect(popup(page)).toContainText('1호기 2건 · 2호기 1건');
    await expect(popup(page).locator('img')).toHaveCount(0);
    await popup(page).getByRole('button', { name: '미확인 목록 보기' }).click();
    await expect(page).toHaveURL(/\/live$/);
    await expect(page.locator('#unconfirmed-title')).toBeFocused();
    await expect(page.getByTestId('list-unconfirmed')).toHaveText('6');
  });

  test('키보드: Tab으로 알림에 가서 Enter로 확인, Esc로 닫기', async ({ page }) => {
    await page.goto('/live');
    await capture(page, '1호기', '이상 가능성');
    await expect(popup(page)).toBeVisible();
    // 알림은 포커스를 빼앗지 않는다. 주 메뉴 마지막 탭(통계) 다음 Tab 순서에 있다.
    await page.getByRole('link', { name: '통계', exact: true }).focus();
    await page.keyboard.press('Tab');
    await expect(popup(page).getByRole('button', { name: '약포지 확인' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(popup(page)).toHaveCount(0);
    await expect(page.getByRole('link', { name: '통계', exact: true })).toBeFocused(); // 들어오기 전 위치로 복귀

    await capture(page, '1호기', '판독 불가');
    await expect(popup(page)).toBeVisible();
    await page.getByRole('link', { name: '통계', exact: true }).focus();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/inspections\/LIVE-0002$/);
  });

  test('알림 카드가 키보드 포커스를 가리지 않음(WCAG 2.4.11)', async ({ page }) => {
    await page.goto('/live');
    await capture(page, '1호기', '이상 가능성');
    await expect(popup(page)).toBeVisible();
    // 본문의 링크·버튼을 키보드로 차례로 지나가며, 포커스한 곳이 카드에 가려지지 않는지 본다.
    const targets = page.locator('#main-content').locator('a[href], button:not([disabled]), summary');
    for (let index = 0; index < await targets.count(); index += 1) {
      const target = targets.nth(index);
      if (!(await target.isVisible())) continue;
      await target.focus();
      const card = (await popup(page).boundingBox())!;
      const box = (await target.boundingBox())!;
      const overlaps = box.x < card.x + card.width && card.x < box.x + box.width && box.y < card.y + card.height && card.y < box.y + box.height;
      expect(overlaps, `${index}번째 · ${await target.textContent()}`).toBe(false);
    }
  });

  test('알림 카드가 떠 있을 때 본문의 빈 곳을 눌러도 화면이 움직이지 않음', async ({ page }) => {
    await page.goto('/live');
    await capture(page, '1호기', '이상 가능성');
    await expect(popup(page)).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.getByRole('main').getByText('장비별 촬영 현황과').click();
    await expect(page.locator('#main-content')).toBeFocused();
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  });

  test('S-04 입력 중에 알림 확인: 이동 전 확인 창', async ({ page }) => {
    await page.goto('/live');
    await page.getByRole('link', { name: '1호기 #0142 약포지 확인' }).click();
    // 판정 화면이 뜬 뒤에 누른다(실시간 검수의 최근 판정에도 "AI 오검출" 글자가 있다).
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('1호기 · #0142 약포지 판정');
    await chooseDecision(page, 'AI 오검출');
    await capture(page, '2호기', '이상 가능성');
    await popup(page).getByRole('button', { name: '약포지 확인' }).click();
    await expect(page.locator('.ant-modal-confirm-title')).toHaveText('저장하지 않은 판정이 있습니다');
    await page.getByRole('button', { name: '계속 입력' }).click();
    await expect(page).toHaveURL(/DEMO-001$/);
    await popup(page).getByRole('button', { name: '약포지 확인' }).click();
    await page.getByRole('button', { name: '저장하지 않고 이동' }).click();
    await expect(page).toHaveURL(/LIVE-0001$/);
    await expect(page.getByRole('link', { name: '← 이전 화면으로' })).toHaveAttribute('href', '/inspections/DEMO-001');
  });

  test('알림음 끄기: 소리는 나지 않아도 시각 알림 유지', async ({ page }) => {
    await page.goto('/live');
    await capture(page, '1호기', '이상 가능성');
    await expect(popup(page)).toBeVisible();
    await expect(page.getByTestId('sound-plays')).toHaveText('1');
    await popup(page).getByRole('button', { name: '닫기' }).click();

    const toggle = page.getByRole('switch', { name: '알림음' });
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-checked', 'false');
    await page.waitForTimeout(1100); // 연속 알림음 묶음 간격
    await capture(page, '2호기', '이상 가능성');
    await expect(popup(page)).toContainText('2호기 · #0128');
    await expect(popup(page)).toContainText('알림음 꺼짐');
    await expect(page.getByTestId('sound-plays')).toHaveText('1');
  });

  test('브라우저 끊김 중 촬영은 재연결 후 순서대로 들어와 알림', async ({ page, context }) => {
    await page.goto('/live');
    // 화면이 열린 뒤에 끊는다. 먼저 끊으면 로그인 확인이 실패해 실시간 검수가 열리지 않는다.
    await expect(badge(page)).toHaveAttribute('aria-label', '미확인 3건');
    await context.setOffline(true);
    await capture(page, '1호기', '이상 가능성');
    await capture(page, '2호기', '이상 가능성');
    await page.waitForTimeout(600);
    await expect(popup(page)).toHaveCount(0);
    await expect(badge(page)).toHaveAttribute('aria-label', '미확인 3건');
    await context.setOffline(false);
    await expect(popup(page)).toContainText('새로 확인할 약포지가 2건 있습니다');
    await expect(badge(page)).toHaveAttribute('aria-label', '미확인 5건');
  });

  test('판정을 저장하면 그 건은 알림에서 빠짐', async ({ page }) => {
    await page.goto('/live');
    await capture(page, '1호기', '이상 가능성');
    await expect(popup(page)).toBeVisible();
    await popup(page).getByRole('button', { name: '약포지 확인' }).click();
    await chooseDecision(page, 'AI 오검출');
    await page.getByRole('button', { name: '판정 저장' }).click();
    await expect(page).toHaveURL(/\/live$/);
    await expect(popup(page)).toHaveCount(0);
    await softNavigate(page, '/history');
    await expect(popup(page)).toHaveCount(0);
  });
});
