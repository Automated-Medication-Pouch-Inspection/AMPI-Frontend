import { expect, pagination, pick, query, resultHeading, resultRows, selectBox, setDevCheckbox, setHistoryDelay, softNavigate, test, waitLoaded } from './fixtures';

// S-05 검수 이력(docs/plan-s03-s05.md §4-3). 가상 데이터 기준: 최근 7일·1호기 = 56건(8건씩 7쪽).
const FAIL_HISTORY = '이력 조회를 서버 오류로 실패시키기';

test.describe('S-05 검수 이력', () => {
  test('첫 진입: 기본 조건(오늘)으로 결과 표시, URL 쿼리 없음', async ({ page }) => {
    await page.goto('/history');
    await waitLoaded(page);
    expect(query(page)).toEqual({});
    expect(await resultRows(page).count()).toBeGreaterThan(0);
    await expect(page.getByText('기본 조회: 오늘 · 최신순')).toBeVisible();
  });

  test('조회 전: 입력만 바꾸면 URL·결과 그대로, 안내 문구 표시', async ({ page }) => {
    await page.goto('/history');
    await waitLoaded(page);
    const title = await resultHeading(page).innerText();
    await pick(page, 'filter-period', '최근 7일');
    await pick(page, 'filter-device', '1호기');
    await expect(page.getByText('조건을 바꿨습니다.', { exact: false })).toBeVisible();
    await page.waitForTimeout(500);
    expect(query(page)).toEqual({});
    expect(await resultHeading(page).innerText()).toBe(title);
  });

  test('조회: 요청 중 재요청 무시, 성공한 뒤에 URL 변경', async ({ page }) => {
    await page.goto('/history');
    await waitLoaded(page);
    await pick(page, 'filter-period', '최근 7일');
    await pick(page, 'filter-device', '1호기');
    await setHistoryDelay(page, 1500);
    await page.getByRole('button', { name: '조회', exact: true }).click();
    const busy = page.getByRole('button', { name: '조회 중…' });
    await expect(busy).toHaveAttribute('aria-disabled', 'true');
    await busy.click({ force: true }); // aria-disabled라 강제 클릭: 무시되어야 한다
    expect(query(page)).toEqual({});
    await waitLoaded(page);
    expect(query(page)).toMatchObject({ period: '7d', device: 'device-1' });
    await expect(resultHeading(page)).toContainText('56');
    await expect(resultRows(page)).toHaveCount(8);
  });

  test('페이지 이동: URL page 갱신, 포커스 유지, 끝 쪽에서 다음 비활성', async ({ page }) => {
    await page.goto('/history?period=7d&device=device-1');
    await waitLoaded(page);
    const nav = pagination(page);
    const firstRow = await resultRows(page).first().innerText();
    await nav.getByRole('button', { name: '다음' }).click();
    await waitLoaded(page);
    await expect(page).toHaveURL(/page=2/);
    expect(await resultRows(page).first().innerText()).not.toBe(firstRow);
    await expect(nav.getByRole('button', { name: '2 쪽' })).toHaveAttribute('aria-current', 'page');
    await expect(nav.getByRole('button', { name: '다음' })).toBeFocused();

    await nav.getByRole('button', { name: '7 쪽' }).click();
    await waitLoaded(page);
    await expect(page).toHaveURL(/page=7/);
    const next = nav.getByRole('button', { name: '다음' });
    await expect(next).toHaveAttribute('aria-disabled', 'true');
    await expect(nav).toContainText('49–56 / 56건');
    await next.click({ force: true });
    await page.waitForTimeout(300);
    await expect(page).toHaveURL(/page=7/);
    await expect(next).toBeFocused();
  });

  test('상세 진입 → "검수 이력으로" 복귀 시 같은 URL·쪽 복원', async ({ page }) => {
    await page.goto('/history?period=7d&device=device-1&page=2');
    await waitLoaded(page);
    const before = page.url();
    await page.locator('a.table-link').first().click();
    await page.waitForURL(/\/inspections\//);
    await page.getByRole('link', { name: '검수 이력으로' }).click();
    await page.waitForURL(/\/history/);
    await waitLoaded(page);
    expect(page.url()).toBe(before);
    await expect(pagination(page).getByRole('button', { name: '2 쪽' })).toHaveAttribute('aria-current', 'page');
  });

  test('새로고침·뒤로 가기: 조건과 결과 복원', async ({ page }) => {
    await page.goto('/history?period=7d&device=device-1&page=2');
    await waitLoaded(page);
    const before = page.url();
    await page.reload();
    await waitLoaded(page);
    expect(page.url()).toBe(before);
    await expect(resultHeading(page)).toContainText('56');
    await expect(selectBox(page, 'filter-period')).toContainText('최근 7일');
    await pagination(page).getByRole('button', { name: '3 쪽' }).click();
    await waitLoaded(page);
    await expect(page).toHaveURL(/page=3/);
    await page.goBack();
    await waitLoaded(page);
    expect(page.url()).toBe(before);
    await expect(pagination(page).getByRole('button', { name: '2 쪽' })).toHaveAttribute('aria-current', 'page');
  });

  test('조회 실패: URL·이전 결과·입력 유지, 다시 시도 성공 후 제목으로 포커스', async ({ page }) => {
    await page.goto('/history?period=7d&device=device-1');
    await waitLoaded(page);
    const before = page.url();
    const title = await resultHeading(page).innerText();
    await setDevCheckbox(page, FAIL_HISTORY, true);
    await pick(page, 'filter-period', '최근 30일');
    await page.getByRole('button', { name: '조회', exact: true }).click();
    const alert = page.locator('.history-error');
    await expect(alert).toBeVisible();
    expect(page.url()).toBe(before);
    expect(await resultRows(page).count()).toBeGreaterThan(0);
    expect(await resultHeading(page).innerText()).toBe(title);
    await expect(selectBox(page, 'filter-period')).toContainText('최근 30일');

    await setDevCheckbox(page, FAIL_HISTORY, false);
    await alert.getByRole('button', { name: '다시 시도' }).click();
    await waitLoaded(page);
    await expect(alert).toHaveCount(0);
    await expect(page).toHaveURL(/period=30d/);
    await expect(resultHeading(page)).toBeFocused();
  });

  test('URL로 불러오기 실패 → 다시 시도로 복구', async ({ page }) => {
    await page.goto('/history');
    await waitLoaded(page);
    await setDevCheckbox(page, FAIL_HISTORY, true);
    await softNavigate(page, '/history?period=yesterday&page=2');
    await expect(page.locator('.history-error')).toBeVisible();
    await setDevCheckbox(page, FAIL_HISTORY, false);
    await page.locator('.history-error').getByRole('button', { name: '다시 시도' }).click();
    await waitLoaded(page);
    expect(await resultRows(page).count()).toBeGreaterThan(0);
  });

  test('빈 결과: 안내 표시, 조건 초기화로 기본 조회·제목 포커스', async ({ page }) => {
    await page.goto('/history?period=today&device=device-2&ai=unreadable&decision=actual-error');
    await waitLoaded(page);
    await expect(page.getByText('조건에 맞는 검수 이력이 없습니다.')).toBeVisible();
    await page.locator('.history-empty').getByRole('button', { name: '조건 초기화' }).click();
    await waitLoaded(page);
    expect(query(page)).toEqual({});
    expect(await resultRows(page).count()).toBeGreaterThan(0);
    await expect(resultHeading(page)).toBeFocused();
  });

  test('잘못된 URL 값은 기본값으로 되돌리고 주소창도 정리', async ({ page }) => {
    await page.goto('/history?page=abc&ai=bogus&period=zzz');
    await waitLoaded(page);
    await expect.poll(() => query(page)).toEqual({});
    expect(await resultRows(page).count()).toBeGreaterThan(0);
    await expect(selectBox(page, 'filter-period')).toContainText('오늘');
  });

  test('알 수 없는 장비 ID → 전체 장비, 주소창에서 제거', async ({ page }) => {
    await page.goto('/history?period=7d&device=bogus');
    await waitLoaded(page);
    await expect.poll(() => query(page)).toEqual({ period: '7d' });
    expect(await resultRows(page).count()).toBeGreaterThan(0);
    await expect(page.locator('.result-summary')).not.toContainText('알 수 없는 장비');
  });

  test('마지막 쪽을 넘는 page → 실제 마지막 쪽으로 URL 교체(기록 추가 없음)', async ({ page }) => {
    await page.goto('/history?period=7d&device=device-1&page=99');
    await waitLoaded(page);
    await expect(page).toHaveURL(/page=7/);
    await expect(pagination(page).getByRole('button', { name: '7 쪽' })).toHaveAttribute('aria-current', 'page');
    expect(await page.evaluate(() => history.length)).toBe(2);
  });

  test('키보드만으로 기간 변경·조회', async ({ page }) => {
    await page.goto('/history');
    await waitLoaded(page);
    await page.locator('#filter-period').focus();
    await page.keyboard.press('Enter');
    // 드롭다운이 열리기 전에 방향키를 누르면 무시된다(전체 실행 부하에서 간헐 실패).
    await expect(page.locator('.ant-select-dropdown:visible')).toBeVisible();
    // 부하가 걸리면 antd가 열린 직후의 방향키를 놓친다(4-1 이전부터 있던 간헐 실패). 다른 기간이 활성화될 때까지 다시 누른다.
    await expect(async () => {
      await page.keyboard.press('ArrowDown');
      await expect(page.locator('.ant-select-dropdown:visible .ant-select-item-option-active')).not.toHaveText('오늘', { timeout: 500 });
    }).toPass({ timeout: 5000 });
    await page.keyboard.press('Enter');
    await expect(page.locator('.ant-select').filter({ has: page.locator('#filter-period') })).not.toContainText('오늘');
    await page.getByRole('button', { name: '조회', exact: true }).focus();
    await page.keyboard.press('Enter');
    // 조회 전 결과 문구가 남아 있어 waitLoaded만으로는 새 조회를 기다리지 못한다. URL이 바뀔 때까지 기다린다.
    await expect(page).toHaveURL(/period=(yesterday|7d|30d)/);
    await waitLoaded(page);
    expect(['yesterday', '7d', '30d']).toContain(query(page).period);
  });
});
