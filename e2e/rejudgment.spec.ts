import type { Page } from '@playwright/test';
import { chooseDecision, expect, openDevPanel, setDevCheckbox, softNavigate, test, waitLoaded } from './fixtures';

// 4-1단계: 재판정(V1-410)과 동시 판정 충돌(팀 결정 14·회의 안건 1 임시값).
// 가상 데이터: DEMO-008(1호기 #0139)은 이약사가 AI 오검출로 판정한 건, DEMO-001(#0142)·DEMO-002(2호기 #0126)는 미확인.

const judgmentForm = (page: Page) => page.getByRole('form', { name: '약사 판정 변경' });
const status = (page: Page) => page.getByTestId('judgment-status');
const historyEntries = (page: Page) => page.getByTestId('judgment-history-entry');

/** 실시간 검수에서 약포지를 열고 판정 화면이 뜰 때까지 기다린다(이전 화면의 같은 글자를 누르지 않도록). */
async function openFromLive(page: Page, label: string) {
  await page.getByRole('link', { name: `${label} 약포지 확인` }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(`${label.replace(' ', ' · ')} 약포지 판정`);
}

async function setSaveDelay(page: Page, ms: number) {
  await openDevPanel(page);
  const box = page.getByLabel('저장 지연(밀리초)');
  await box.fill(String(ms));
  await box.press('Tab');
}

test.describe('재판정', () => {
  test('다른 약사의 판정: 판정자·시각을 보여 준 뒤 재확인, 취소하면 그대로', async ({ page }) => {
    await page.goto('/inspections/DEMO-008');
    await expect(page.getByText('이약사의 판정입니다. 변경하기 전에 다시 확인합니다.', { exact: false })).toBeVisible();
    await page.getByRole('button', { name: '판정 변경' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('다른 약사의 판정을 변경할까요?');
    await expect(dialog).toContainText('이약사님이 14:31:58에 AI 오검출로 판정했습니다');
    // 다른 약사 판정을 바꾸는 버튼에 처음 포커스를 두지 않는다.
    await expect(dialog.getByRole('button', { name: '취소' })).toBeFocused();
    await dialog.getByRole('button', { name: '취소' }).click();
    await expect(dialog).toBeHidden();
    await expect(judgmentForm(page)).toHaveCount(0);
    await expect(page.getByRole('button', { name: '판정 변경' })).toBeVisible();
  });

  test('받침이 있는 이름도 "님이"로 자연스럽게 읽힌다', async ({ page }) => {
    // 시연 계정은 모두 "약사"로 끝난다. 실제 이름으로 바꿔 확인한다.
    await page.route('**/src/mocks/inspections.ts*', async route => {
      const response = await route.fetch();
      await route.fulfill({ response, body: (await response.text()).replaceAll('이약사', '박민준') });
    });
    await page.goto('/inspections/DEMO-008');
    await page.getByRole('button', { name: '판정 변경' }).click();
    await expect(page.getByRole('dialog')).toContainText('박민준님이 14:31:58에 AI 오검출로 판정했습니다');
  });

  test('재확인 후 저장된 판정으로 채워진 폼, 바꾸지 않고 저장하면 인라인 오류', async ({ page }) => {
    await page.goto('/inspections/DEMO-008');
    await page.getByRole('button', { name: '판정 변경' }).click();
    await page.getByRole('dialog').getByRole('button', { name: '판정 변경' }).click();
    await expect(judgmentForm(page)).toBeVisible();
    await expect(page.getByRole('radio', { name: 'AI 오검출' })).toBeChecked();
    await expect(page.getByRole('radio', { name: 'AI 오검출' })).toBeFocused();
    await expect(page.getByLabel('메모')).toHaveValue('그림자를 정제로 인식');
    await page.getByRole('button', { name: '판정 변경 저장' }).click();
    await expect(page.locator('#decision-error')).toContainText('저장된 판정과 같습니다');
  });

  test('재판정 저장 → 복귀·안내, 다시 열면 현재 판정과 판정 기록(이전 판정 보존)', async ({ page }) => {
    await page.goto('/live');
    await softNavigate(page, '/inspections/DEMO-008');
    await page.getByRole('button', { name: '판정 변경' }).click();
    await page.getByRole('dialog').getByRole('button', { name: '판정 변경' }).click();
    await chooseDecision(page, '실제 오류');
    await page.locator('.ant-select').filter({ has: page.locator('#error-type') }).click();
    await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: '정제 과다' }).click();
    await page.getByRole('button', { name: '판정 변경 저장' }).click();
    await expect(page).toHaveURL(/\/live$/);
    await expect(page.locator('.flash-notice')).toContainText('1호기 #0139 판정을 변경했습니다 · 실제 오류 · 정제 과다 · 김약사');
    // 재판정은 미확인 수를 바꾸지 않는다.
    await expect(page.getByTestId('topbar-unconfirmed')).toHaveAttribute('aria-label', '미확인 3건');

    await softNavigate(page, '/inspections/DEMO-008');
    await expect(historyEntries(page)).toHaveCount(2);
    await expect(historyEntries(page).nth(0)).toContainText('현재 판정');
    await expect(historyEntries(page).nth(0)).toContainText('실제 오류 · 정제 과다');
    await expect(historyEntries(page).nth(0)).toContainText('김약사');
    await expect(historyEntries(page).nth(1)).toContainText('최초 판정');
    await expect(historyEntries(page).nth(1)).toContainText('AI 오검출');
    await expect(historyEntries(page).nth(1)).toContainText('이약사');
    await expect(historyEntries(page).nth(1)).toContainText('그림자를 정제로 인식');
    // 내 판정은 재확인 없이 바로 수정한다(임시값).
    await page.getByRole('button', { name: '판정 변경' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(judgmentForm(page)).toBeVisible();
  });

  test('변경 취소: 바꾼 내용이 있으면 확인, 버리면 보기로 돌아가고 포커스는 판정 변경 버튼', async ({ page }) => {
    await page.goto('/inspections/DEMO-008');
    await page.getByRole('button', { name: '판정 변경' }).click();
    await page.getByRole('dialog').getByRole('button', { name: '판정 변경' }).click();
    await page.getByLabel('메모').fill('다시 확인');
    await page.getByRole('button', { name: '변경 취소' }).click();
    const dialog = page.getByRole('dialog', { name: '변경한 내용을 버릴까요?' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: '변경 버리기' }).click();
    await expect(judgmentForm(page)).toHaveCount(0);
    await expect(page.getByRole('button', { name: '판정 변경' })).toBeFocused();
    await expect(historyEntries(page)).toHaveCount(0);
  });

  test('권한 없음(403): 버튼은 숨기지 않고, 저장 시 권한 문구·입력 유지·기존 판정 유지', async ({ page }) => {
    await page.goto('/inspections/DEMO-008');
    await setDevCheckbox(page, '재판정을 권한 없음(403)으로 거부', true);
    await page.getByRole('button', { name: '판정 변경' }).click();
    await page.getByRole('dialog').getByRole('button', { name: '판정 변경' }).click();
    await page.getByLabel('메모').fill('권한 확인');
    await page.getByRole('button', { name: '판정 변경 저장' }).click();
    await expect(page.locator('.save-error')).toContainText('권한이 없습니다');
    await expect(page.locator('.save-error')).toContainText('저장된 판정은 바뀌지 않았습니다');
    await expect(page.getByLabel('메모')).toHaveValue('권한 확인');
    await expect(page).toHaveURL(/DEMO-008$/);
  });

  test('이력에서 연 지난 기록도 재판정, 저장 후 같은 이력 URL로 복귀', async ({ page }) => {
    await page.goto('/history?period=7d&decision=false-positive&page=2');
    await waitLoaded(page);
    const historyUrl = page.url();
    await page.locator('a.table-link').first().click();
    await page.waitForURL(/\/inspections\//);
    await page.getByRole('button', { name: '판정 변경' }).click();
    // 판정자가 김약사면 확인 없이, 다른 약사면 확인 창을 거친다.
    const confirm = page.getByRole('dialog');
    await expect(confirm.or(judgmentForm(page))).toBeVisible();
    if (await confirm.isVisible()) await confirm.getByRole('button', { name: '판정 변경' }).click();
    await chooseDecision(page, '실제 오류');
    await page.locator('.ant-select').filter({ has: page.locator('#error-type') }).click();
    await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: '기타' }).click();
    await page.getByRole('button', { name: '판정 변경 저장' }).click();
    await expect(page).toHaveURL(historyUrl);
    await expect(page.locator('.flash-notice')).toContainText('판정을 변경했습니다 · 실제 오류 · 기타');
  });
});

test.describe('동시 판정 충돌', () => {
  test('먼저 저장된 판정 인정: "저장된 판정 유지"를 고르면 내 입력은 저장하지 않음', async ({ page }) => {
    await page.goto('/live');
    await setDevCheckbox(page, '다음 저장 직전에 박약사가 먼저 판정(동시 저장)', true);
    await openFromLive(page, '1호기 #0142');
    await chooseDecision(page, '실제 오류');
    await page.locator('.ant-select').filter({ has: page.locator('#error-type') }).click();
    await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: '정제 부족' }).click();
    await page.getByRole('button', { name: '판정 저장' }).click();

    const dialog = page.getByRole('dialog', { name: '다른 약사가 먼저 판정했습니다' });
    await expect(dialog).toContainText(/박약사님이 \d{2}:\d{2}:\d{2}에 AI 오검출로 판정했습니다/);
    await expect(dialog).toContainText('바꾸면 박약사의 판정은 판정 기록에 남습니다');
    await expect(dialog.getByRole('button', { name: '저장된 판정 유지' })).toBeFocused();
    await dialog.getByRole('button', { name: '저장된 판정 유지' }).click();

    await expect(page).toHaveURL(/DEMO-001$/);
    await expect(status(page)).toContainText('박약사의 판정을 유지했습니다. 입력한 내용은 저장하지 않았습니다.');
    await expect(status(page)).toBeFocused();
    await expect(page.locator('.detail-list')).toContainText('박약사');
    await expect(page.getByRole('button', { name: '판정 변경' })).toBeVisible();
    // 다른 약사의 저장으로 미확인은 줄었다.
    await expect(page.getByTestId('topbar-unconfirmed')).toHaveAttribute('aria-label', '미확인 2건');
  });

  test('"내 판정으로 변경"을 고르면 재판정으로 저장되고 박약사 판정은 기록에 남음', async ({ page }) => {
    await page.goto('/live');
    await setDevCheckbox(page, '다음 저장 직전에 박약사가 먼저 판정(동시 저장)', true);
    await openFromLive(page, '1호기 #0142');
    await chooseDecision(page, '실제 오류');
    await page.locator('.ant-select').filter({ has: page.locator('#error-type') }).click();
    await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: '정제 부족' }).click();
    await page.getByRole('button', { name: '판정 저장' }).click();
    await page.getByRole('dialog', { name: '다른 약사가 먼저 판정했습니다' }).getByRole('button', { name: '내 판정으로 변경' }).click();

    await expect(page).toHaveURL(/\/live$/);
    await expect(page.locator('.flash-notice')).toContainText('1호기 #0142 판정을 변경했습니다 · 실제 오류 · 정제 부족 · 김약사');
    await expect(page.getByTestId('topbar-unconfirmed')).toHaveAttribute('aria-label', '미확인 2건');

    await softNavigate(page, '/inspections/DEMO-001');
    await expect(historyEntries(page)).toHaveCount(2);
    await expect(historyEntries(page).nth(0)).toContainText('김약사');
    await expect(historyEntries(page).nth(1)).toContainText('AI 오검출');
    await expect(historyEntries(page).nth(1)).toContainText('박약사');
  });

  test('입력 중 다른 약사의 판정이 실시간으로 오면 안내하고 입력 유지, 저장 시 재확인', async ({ page }) => {
    await page.goto('/live');
    await openFromLive(page, '2호기 #0126');
    await page.getByLabel('메모').fill('직접 확인 중');
    await openDevPanel(page);
    await page.getByRole('button', { name: '열린 약포지를 박약사가 판정(실시간)' }).click();
    await expect(status(page)).toContainText(/박약사님이 \d{2}:\d{2}:\d{2}에 AI 오검출로 판정했습니다\. 입력한 내용은 그대로 있습니다/);
    await expect(page.getByLabel('메모')).toHaveValue('직접 확인 중');
    await chooseDecision(page, '실제 오류');
    await page.locator('.ant-select').filter({ has: page.locator('#error-type') }).click();
    await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: '정제 과다' }).click();
    await page.getByRole('button', { name: '판정 저장' }).click();
    await expect(page.getByRole('dialog', { name: '다른 약사가 먼저 판정했습니다' })).toBeVisible();
  });

  test('입력 전이면 다른 약사의 판정이 오는 즉시 보기로 바뀌고 안내', async ({ page }) => {
    await page.goto('/live');
    await openFromLive(page, '2호기 #0126');
    await expect(page.getByRole('form', { name: '약사 판정 입력' })).toBeVisible();
    await openDevPanel(page);
    await page.getByRole('button', { name: '열린 약포지를 박약사가 판정(실시간)' }).click();
    await expect(status(page)).toContainText(/박약사님이 \d{2}:\d{2}:\d{2}에 AI 오검출로 판정했습니다\.$/);
    await expect(page.getByRole('form', { name: '약사 판정 입력' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: '판정 변경' })).toBeVisible();
    await expect(page.getByTestId('topbar-unconfirmed')).toHaveAttribute('aria-label', '미확인 2건');
  });

  test('내 입력이 먼저 저장된 판정과 같으면 묻지 않고 저장된 판정 유지', async ({ page }) => {
    await page.goto('/live');
    await openFromLive(page, '2호기 #0126');
    // 입력을 시작한 뒤(폼 고정) 박약사가 AI 오검출로 판정한다.
    await chooseDecision(page, 'AI 오검출');
    await openDevPanel(page);
    await page.getByRole('button', { name: '열린 약포지를 박약사가 판정(실시간)' }).click();
    await expect(status(page)).toContainText('입력한 내용은 그대로 있습니다');
    await page.getByRole('button', { name: '판정 저장' }).click();
    await expect(status(page)).toContainText('입력한 판정과 같아 따로 저장하지 않았습니다');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByRole('button', { name: '판정 변경' })).toBeVisible();
  });

  test('저장 중 다시 누르거나 충돌 후 다시 보내도 요청은 중복되지 않음', async ({ page }) => {
    await page.goto('/live');
    await setSaveDelay(page, 600);
    await setDevCheckbox(page, '다음 저장 직전에 박약사가 먼저 판정(동시 저장)', true);
    await openFromLive(page, '1호기 #0142');
    await chooseDecision(page, 'AI 오검출');
    const save = page.getByRole('button', { name: '판정 저장' });
    await save.click();
    await page.getByRole('button', { name: '저장 중…' }).click({ force: true });
    await expect(page.getByRole('dialog', { name: '다른 약사가 먼저 판정했습니다' })).toBeVisible();
    await expect(page.getByTestId('save-request-count')).toHaveText('서버에 도달한 저장 요청 1회');
  });

  test('응답만 끊긴 저장을 같은 내용으로 다시 보내면 같은 번호로 한 번만 처리되고 내 판정으로 저장 완료', async ({ page }) => {
    await page.goto('/live');
    await setDevCheckbox(page, '다음 저장은 서버에 반영하고 응답만 끊기(네트워크 오류)', true);
    await openFromLive(page, '1호기 #0142');
    await chooseDecision(page, 'AI 오검출');
    await page.getByLabel('메모').fill('그림자');
    await page.getByRole('button', { name: '판정 저장' }).click();
    await expect(page.locator('.save-error')).toContainText('네트워크 연결이 끊겨');
    await expect(page.getByTestId('save-request-count')).toHaveText('서버에 도달한 저장 요청 1회');
    await page.getByRole('button', { name: '판정 저장' }).click();
    // 같은 번호라 서버는 처리한 결과를 돌려준다. "다른 약사가 먼저 판정" 확인 창이 뜨지 않는다.
    await expect(page).toHaveURL(/\/live$/);
    await expect(page.locator('.flash-notice')).toContainText('1호기 #0142 판정이 저장됐습니다 · AI 오검출');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByTestId('save-request-count')).toHaveText('서버에 도달한 저장 요청 1회');
  });

  test('응답이 끊긴 뒤 내용을 고쳐 다시 보내면 새 번호라 고친 내용이 무시되지 않음', async ({ page }) => {
    await page.goto('/live');
    await setDevCheckbox(page, '다음 저장은 서버에 반영하고 응답만 끊기(네트워크 오류)', true);
    await openFromLive(page, '1호기 #0142');
    await chooseDecision(page, 'AI 오검출');
    await page.getByRole('button', { name: '판정 저장' }).click();
    await expect(page.locator('.save-error')).toContainText('네트워크 연결이 끊겨');
    await page.getByLabel('메모').fill('고친 메모');
    await page.getByRole('button', { name: '판정 저장' }).click();
    // 새 요청으로 서버에 닿는다(예전 결과를 그대로 돌려받지 않는다).
    await expect(page.getByTestId('save-request-count')).toHaveText('서버에 도달한 저장 요청 2회');
  });
});
