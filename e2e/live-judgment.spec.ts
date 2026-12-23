import type { Page } from '@playwright/test';
import { chooseDecision, expect, setDevCheckbox, test } from './fixtures';

// 1단계 회귀(docs/plan-s03-s05.md §8 완료 조건 2·4·8). 3단계에서 실시간 이벤트로 장비 상태를 바꾼 뒤에도 그대로 동작해야 한다.
test.describe('1단계 실시간 검수 → 판정', () => {
  test('미확인 건 판정 저장 → /live 복귀, 배지·집계·목록이 함께 1 줄어듦', async ({ page }) => {
    await page.goto('/live');
    await expect(page.getByTestId('topbar-unconfirmed')).toHaveAttribute('aria-label', '미확인 3건');
    await page.getByRole('link', { name: '1호기 #0142 약포지 확인' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('1호기 · #0142 약포지 판정');
    await chooseDecision(page, 'AI 오검출');
    await page.getByRole('button', { name: '판정 저장' }).click();
    await expect(page).toHaveURL(/\/live$/);
    await expect(page.locator('.flash-notice')).toContainText('1호기 #0142 판정이 저장됐습니다 · AI 오검출');
    await expect(page.getByTestId('topbar-unconfirmed')).toHaveAttribute('aria-label', '미확인 2건');
    await expect(page.getByTestId('summary-unconfirmed')).toHaveText('2');
    await expect(page.getByTestId('list-unconfirmed')).toHaveText('2');
  });

  test('저장 실패: 입력 유지, 원인 문구, 미확인 유지', async ({ page }) => {
    await page.goto('/live');
    await setDevCheckbox(page, '판정 저장을 서버 오류로 실패시키기', true);
    await page.getByRole('link', { name: '1호기 #0142 약포지 확인' }).click();
    await chooseDecision(page, 'AI 오검출');
    await page.getByLabel('메모').fill('그림자');
    await page.getByRole('button', { name: '판정 저장' }).click();
    await expect(page.locator('.save-error')).toContainText('서버 오류로 저장하지 못했습니다');
    await expect(page.getByLabel('메모')).toHaveValue('그림자');
    await expect(page).toHaveURL(/DEMO-001$/);
    await expect(page.getByTestId('topbar-unconfirmed')).toHaveAttribute('aria-label', '미확인 3건');
  });

  test('장비 오프라인은 장비 카드·안내에만, 브라우저 배너는 없음', async ({ page }) => {
    await page.goto('/live');
    await setDevCheckbox(page, '2호기 장비 오프라인', true);
    await expect(page.getByTestId('device-card-device-2')).toContainText('검수 중단');
    await expect(page.locator('.connection-banner')).toHaveCount(0);
  });
});

// 7단계: 저장하지 않은 판정은 어떤 길로 나가도 확인한 뒤에만 버린다.
test.describe('저장하지 않은 판정 이탈 확인', () => {
  async function startJudgment(page: Page) {
    await page.goto('/live');
    await page.getByRole('link', { name: '1호기 #0142 약포지 확인' }).click();
    await chooseDecision(page, 'AI 오검출');
    await page.getByLabel('메모').fill('그림자');
  }
  const dialog = (page: Page) => page.getByRole('dialog');

  const exits: [string, (page: Page) => Promise<unknown>, RegExp][] = [
    ['상단 탭', page => page.getByRole('link', { name: '검수 이력', exact: true }).click(), /\/history$/],
    ['상단 장비 요약', page => page.getByTestId('topbar-devices').click(), /\/devices$/],
    ['복귀 링크', page => page.getByRole('link', { name: '← 실시간 검수로' }).click(), /\/live$/],
    ['직전 약포지', page => page.getByRole('link', { name: '#0141 판정 화면 보기' }).click(), /\/inspections\/(?!DEMO-001$)/],
    ['브라우저 뒤로 가기', page => page.evaluate(() => history.back()), /\/live$/],
  ];
  for (const [name, leave, destination] of exits) {
    test(`${name}: 계속 입력하면 그대로, 이동을 고르면 이동`, async ({ page }) => {
      await startJudgment(page);
      await leave(page);
      await expect(dialog(page)).toContainText('저장하지 않은 판정이 있습니다');
      await page.getByRole('button', { name: '계속 입력' }).click();
      await expect(dialog(page)).toBeHidden();
      await expect(page).toHaveURL(/DEMO-001$/);
      await expect(page.getByLabel('메모')).toHaveValue('그림자');
      await leave(page);
      await page.getByRole('button', { name: '저장하지 않고 이동' }).click();
      await expect(page).toHaveURL(destination);
      await expect(dialog(page)).toBeHidden();
    });
  }

  test('확인 창에서 바로 Enter를 눌러도 이동하지 않고 입력이 남는다', async ({ page }) => {
    await startJudgment(page);
    await page.getByRole('link', { name: '검수 이력', exact: true }).click();
    await expect(page.getByRole('button', { name: '계속 입력' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(dialog(page)).toBeHidden();
    await expect(page).toHaveURL(/DEMO-001$/);
    await expect(page.getByLabel('메모')).toHaveValue('그림자');
  });

  test('확인 창에서 뒤로 가기를 또 눌러도 창은 하나, 입력은 유지', async ({ page }) => {
    await startJudgment(page);
    await page.evaluate(() => history.back());
    await expect(dialog(page)).toBeVisible();
    await page.evaluate(() => history.back());
    await page.waitForTimeout(300);
    await expect(dialog(page)).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toBeHidden();
    await expect(page).toHaveURL(/DEMO-001$/);
    await expect(page.getByLabel('메모')).toHaveValue('그림자');
  });

  test('입력이 없거나 저장을 마치면 묻지 않음', async ({ page }) => {
    await page.goto('/live');
    await page.getByRole('link', { name: '1호기 #0142 약포지 확인' }).click();
    await page.getByRole('link', { name: '검수 이력', exact: true }).click();
    await expect(page).toHaveURL(/\/history$/);
    await startJudgment(page);
    await page.getByRole('button', { name: '판정 저장' }).click();
    await expect(page).toHaveURL(/\/live$/);
    await expect(dialog(page)).toHaveCount(0);
  });
});
