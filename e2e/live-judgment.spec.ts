import { expect, setDevCheckbox, test } from './fixtures';

// 1단계 회귀(docs/plan-s03-s05.md §8 완료 조건 2·4·8). 3단계에서 실시간 이벤트로 장비 상태를 바꾼 뒤에도 그대로 동작해야 한다.
test.describe('1단계 실시간 검수 → 판정', () => {
  test('미확인 건 판정 저장 → /live 복귀, 배지·집계·목록이 함께 1 줄어듦', async ({ page }) => {
    await page.goto('/live');
    await expect(page.getByTestId('topbar-unconfirmed')).toHaveAttribute('aria-label', '미확인 3건');
    await page.getByRole('link', { name: '1호기 #0142 약포지 확인' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('1호기 · #0142 약포지 판정');
    await page.getByText('AI 오검출', { exact: true }).click();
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
    await page.getByText('AI 오검출', { exact: true }).click();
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
