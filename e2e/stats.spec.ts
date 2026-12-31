import type { Download, Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { chooseDecision, expect, openDevPanel, pick, rightAfterNavigation, setDevCheckbox, softNavigate, test } from './fixtures';

// 5-2단계 통계(S-11, V1-701·702). 가상 데이터 기준 오늘은 2026-11-25(수)다.
// 오늘: 15포, 이상 가능성 3 · 판독 불가 1, 판정 완료 1건(DEMO-008 AI 오검출) · 미판정 3건.

const status = (page: Page) => page.getByTestId('stats-status');

async function waitStats(page: Page) {
  await expect(status(page)).toHaveText(/검수 \d+건$/, { timeout: 8000 });
}

/** antd 버튼형 라디오는 input이 가려져 있어 보이는 버튼을 누른다. */
async function chooseUnit(page: Page, label: '일' | '주' | '월') {
  await page.locator('.ant-radio-button-wrapper').filter({ hasText: new RegExp(`^${label}$`) }).click();
  await expect(page.getByRole('radio', { name: label })).toBeChecked();
}

async function readDownload(download: Download) {
  return readFile(await download.path());
}

test.describe('5-2단계 통계', () => {
  test('상단 탭으로 들어가고, 오늘 하루를 기본으로 보여 준다', async ({ page }) => {
    await page.goto('/live');
    await page.getByRole('navigation', { name: '주 메뉴' }).getByRole('link', { name: '통계' }).click();
    await expect(page).toHaveURL(/\/stats$/);
    await expect(page).toHaveTitle(/검수 통계/);
    await waitStats(page);
    await expect(page.getByRole('link', { name: '통계' })).toHaveAttribute('aria-current', 'page');
    await expect(page.getByTestId('stats-range')).toHaveText('2026년 11월 25일(수)');
    await expect(page.getByTestId('stats-total')).toContainText('15포');
    await expect(page.getByTestId('stats-anomaly')).toContainText('AI 이상 가능성 3 · 판독 불가 1');
    await expect(page.getByTestId('stats-rate')).toContainText('100%');
    await expect(page.getByTestId('stats-rate')).toContainText('판정 완료 1건 중 1건 · 미판정 3건');
    await expect(page.getByRole('heading', { name: '시간대별 검수 건수' })).toBeVisible();
    await expect(page.getByTestId('stats-sum')).toHaveText('선택 기간 합계 15포');
    await expect(page.getByTestId('stats-rate-notice')).toHaveCount(0);
  });

  test('주·월로 바꾸면 주소에 남고, 새로고침해도 같은 기간을 본다', async ({ page }) => {
    await page.goto('/stats');
    await waitStats(page);
    await chooseUnit(page, '주');
    await expect(page).toHaveURL(/\/stats\?unit=week$/);
    await expect(page.getByTestId('stats-range')).toHaveText('2026년 11월 23일(월) ~ 11월 25일(수)');
    await expect(page.getByText('오늘까지 집계')).toBeVisible();
    await expect(page.getByRole('heading', { name: '날짜별 검수 건수' })).toBeVisible();
    await expect(page.getByTestId('stats-bars').locator('li')).toHaveCount(3);

    // 키보드로 연도를 한 자리씩 쳐도 중간값(0002년 등)으로 조회하거나 기록을 남기지 않는다.
    const historyLength = await page.evaluate(() => history.length);
    await page.getByLabel('기준 날짜').fill('0002-11-10');
    await page.getByLabel('기준 날짜').fill('2026-11-10');
    await page.getByLabel('기준 날짜').press('Enter');
    await expect(page).toHaveURL(/\/stats\?unit=week&date=2026-11-10$/);
    await expect(page.getByTestId('stats-range')).toHaveText('2026년 11월 9일(월) ~ 11월 15일(일)');
    await expect(page.getByText('오늘까지 집계')).toHaveCount(0);
    expect(await page.evaluate(() => history.length)).toBe(historyLength + 1);
    await expect(page.getByTestId('stats-bars').locator('li')).toHaveCount(7);

    await chooseUnit(page, '월');
    await expect(page).toHaveURL(/\/stats\?unit=month&date=2026-11-10$/);
    await expect(page.getByTestId('stats-range')).toHaveText('2026년 11월 1일(일) ~ 11월 25일(수)');

    await page.reload();
    await waitStats(page);
    await expect(page.getByRole('radio', { name: '월' })).toBeChecked();
    await expect(page.getByLabel('기준 날짜')).toHaveValue('2026-11-10');
    await page.goBack();
    await expect(page).toHaveURL(/\/stats\?unit=week&date=2026-11-10$/);
    await expect(page.getByTestId('stats-range')).toHaveText('2026년 11월 9일(월) ~ 11월 15일(일)');
  });

  test('날짜를 바꾼 바로 다음 순간에 단위를 바꿔도 날짜가 남는다', async ({ page }) => {
    await page.goto('/stats');
    await waitStats(page);
    await rightAfterNavigation(page, '/stats?date=2026-11-10', () => document.querySelector<HTMLElement>('input[type=radio][value=week]')!.click());
    await page.getByLabel('기준 날짜').fill('2026-11-10');
    await page.getByLabel('기준 날짜').press('Enter');
    await expect(page.getByRole('radio', { name: '주' })).toBeChecked();
    await expect(page.getByTestId('stats-range')).toHaveText('2026년 11월 9일(월) ~ 11월 15일(일)');
    await expect(page).toHaveURL(/\/stats\?unit=week&date=2026-11-10$/);
  });

  test('앞선 날짜를 고치는 답이 다른 탭으로 옮긴 바로 다음 순간에 와도, 옮긴 화면에 그대로 있다', async ({ page }) => {
    // 가상 서버의 답(150ms 넘게 기다리는 것)을 붙잡아 두었다가 정한 순간에 놓아준다.
    await page.addInitScript(() => {
      const w = window as unknown as { holdAnswers?: boolean; releaseAnswers: () => void };
      const waiting: (() => void)[] = [];
      const original = window.setTimeout;
      w.releaseAnswers = () => { w.holdAnswers = false; waiting.splice(0).forEach(answer => answer()); };
      window.setTimeout = ((run: () => void, ms = 0, ...rest: unknown[]) => {
        if (!w.holdAnswers || ms < 150) return original(run, ms, ...rest);
        waiting.push(run);
        return 0;
      }) as unknown as typeof window.setTimeout;
    });
    await page.goto('/devices');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('장비 상태');
    await page.evaluate(() => { (window as unknown as { holdAnswers: boolean }).holdAnswers = true; });
    await softNavigate(page, '/stats?date=2099-01-01');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('검수 통계');
    const acted = await rightAfterNavigation(page, '/devices', () => (window as unknown as { releaseAnswers: () => void }).releaseAnswers());
    await page.getByRole('link', { name: '장비 상태', exact: true }).click();
    await acted();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('장비 상태');
    await expect(page).toHaveURL(/\/devices$/);
  });

  test('오늘보다 뒤의 날짜나 잘못된 값은 서버가 정한 오늘로 정리한다', async ({ page }) => {
    await page.goto('/stats?unit=year&date=2030-01-01');
    await waitStats(page);
    await expect(page).toHaveURL(/\/stats\?date=2026-11-25$/);
    await expect(page.getByRole('radio', { name: '일' })).toBeChecked();
    await expect(page.getByLabel('기준 날짜')).toHaveAttribute('max', '2026-11-25');
  });

  test('판정하면 다음 조회부터 오검출 비율에 들어간다', async ({ page }) => {
    await page.goto('/live');
    await page.getByRole('link', { name: '1호기 #0142 약포지 확인' }).click();
    await chooseDecision(page, '실제 오류');
    await pick(page, 'error-type', '정제 부족');
    await page.getByRole('button', { name: '판정 저장' }).click();
    await expect(page).toHaveURL(/\/live$/);
    await page.getByRole('link', { name: '통계' }).click();
    await waitStats(page);
    await expect(page.getByTestId('stats-rate')).toContainText('50%');
    await expect(page.getByTestId('stats-rate')).toContainText('판정 완료 2건 중 1건 · 미판정 2건');
  });

  test('검수 기록이 없는 기간: 0건, 비율 표시 안 함, 내보내기 막음', async ({ page }) => {
    await page.goto('/stats?date=2026-10-01');
    await waitStats(page);
    await expect(page.getByTestId('stats-total')).toContainText('0포');
    await expect(page.getByTestId('stats-rate')).toContainText('—');
    await expect(page.getByTestId('stats-empty')).toHaveText('이 기간에는 검수 기록이 없습니다.');
    await expect(page.getByTestId('stats-rate-notice')).toContainText('오검출 비율을 표시할 수 없습니다');
    await expect(page.getByRole('button', { name: 'CSV 내보내기' })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'PDF 내보내기' })).toBeDisabled();
    await expect(page.getByText('이 기간에는 내보낼 검수 기록이 없습니다.')).toBeVisible();
  });

  test('불러오기 실패 → 다시 시도', async ({ page }) => {
    await page.goto('/live');
    await setDevCheckbox(page, '통계 요청을 서버 오류로 실패시키기', true);
    await softNavigate(page, '/stats');
    await expect(page.getByTestId('stats-error')).toContainText('통계를 불러오지 못했습니다');
    await expect(page.getByRole('button', { name: 'CSV 내보내기' })).toBeDisabled();
    await setDevCheckbox(page, '통계 요청을 서버 오류로 실패시키기', false);
    await page.getByTestId('stats-error').getByRole('button', { name: '다시 시도' }).click();
    await waitStats(page);
    await expect(page.getByTestId('stats-total')).toContainText('15포');
  });

  test('오프라인이면 연결 확인 문구를 보여 준다', async ({ page, context }) => {
    await page.goto('/stats');
    await waitStats(page);
    await context.setOffline(true);
    await page.getByRole('button', { name: '다시 불러오기' }).click();
    await expect(page.getByTestId('stats-error')).toContainText('네트워크 연결을 확인한 뒤 다시 시도하세요.');
    await context.setOffline(false);
  });

  test('CSV: 조회한 기간 전체, 한글이 깨지지 않게 BOM, 메모는 넣지 않음', async ({ page }) => {
    await page.goto('/stats?unit=week');
    await waitStats(page);
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'CSV 내보내기' }).click()]);
    expect(download.suggestedFilename()).toBe('ampi-stats-2026-11-23_2026-11-25.csv');
    const bytes = await readDownload(download);
    expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const lines = bytes.toString('utf8').replace(/^\uFEFF/, '').trim().split('\r\n');
    expect(lines[0]).toBe('촬영 시각,장비,번호,기준 개수,검출 개수,AI 판정,약사 판정,오류 유형,판정자,판정 시각');
    expect(lines).toHaveLength(1 + 45);
    expect(lines.join('\n')).not.toContain('메모');
    expect(lines.some(line => line.includes('#0142') && line.includes('미확인'))).toBe(true);
    await expect(page.getByRole('status').filter({ hasText: 'CSV 파일을 내려받았습니다' })).toHaveCount(1);
  });

  test('기준을 배우는 중·기준 미확정은 AI 이상 건수에 넣지 않고, CSV에는 상태 이름과 빈 기준으로 적음', async ({ page }) => {
    await page.goto('/live');
    await openDevPanel(page);
    // 1호기는 기준을 정하지 못하고 끝남(#0145), 2호기는 아직 배우는 중(#0128)
    await page.getByRole('button', { name: '1호기 새 검수: 기준 배우기 시작' }).click();
    await page.getByRole('button', { name: '1호기 촬영: 이상 가능성' }).click();
    await page.getByRole('button', { name: '1호기 기준 없이 검수 끝남' }).click();
    await page.getByRole('button', { name: '2호기 새 검수: 기준 배우기 시작' }).click();
    await page.getByRole('button', { name: '2호기 촬영: 이상 가능성' }).click();
    await expect(page.getByTestId('topbar-unconfirmed')).toHaveAttribute('aria-label', '미확인 4건');
    await expect(page.locator('.summary-card').first()).toContainText('17');
    await softNavigate(page, '/stats');
    await waitStats(page);
    await expect(page.getByTestId('stats-total')).toContainText('17포');
    await expect(page.getByTestId('stats-anomaly')).toContainText('AI 이상 가능성 3 · 판독 불가 1');
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'CSV 내보내기' }).click()]);
    const lines = (await readDownload(download)).toString('utf8').trim().split('\r\n');
    expect(lines.find(line => line.includes('#0145'))).toMatch(/,1호기,#0145,,1,기준 미확정,미확인,,,$/);
    expect(lines.find(line => line.includes('#0128'))).toMatch(/,2호기,#0128,,1,기준을 배우는 중,,,,$/);
  });

  test('PDF: 내려받기와 실패 후 다시 시도', async ({ page }) => {
    await page.goto('/live');
    await openDevPanel(page);
    await setDevCheckbox(page, '내보내기를 서버 오류로 실패시키기', true);
    await softNavigate(page, '/stats');
    await waitStats(page);
    await page.getByRole('button', { name: 'PDF 내보내기' }).click();
    await expect(page.getByTestId('stats-export-error')).toContainText('PDF 파일을 만들지 못했습니다');
    await setDevCheckbox(page, '내보내기를 서버 오류로 실패시키기', false);
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('stats-export-error').getByRole('button', { name: '다시 시도' }).click(),
    ]);
    expect(download.suggestedFilename()).toBe('ampi-stats-2026-11-25_2026-11-25.pdf');
    const text = (await readDownload(download)).toString('latin1');
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true);
    expect(text).toContain('Inspections: 15');
    await expect(page.getByTestId('stats-export-error')).toHaveCount(0);
  });
});
