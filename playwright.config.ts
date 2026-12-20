import { defineConfig, devices } from '@playwright/test';

// 프론트엔드 하네스 E2E(docs/harness.md). 개발 서버를 띄워 가상 데이터로 화면 흐름과 접근성을 검사한다.
// PW_CHROMIUM_PATH: 설치된 Playwright 브라우저 버전이 맞지 않을 때 쓸 Chromium 실행 파일 경로(선택).
const executablePath = process.env.PW_CHROMIUM_PATH || undefined;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: 'http://localhost:5173',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    // PC 우선(1440 폭). 태블릿·모바일은 화면이 준비되면 프로젝트를 추가한다.
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 }, launchOptions: { executablePath } } },
  ],
  webServer: {
    command: 'npm run dev -- --port 5173 --strictPort',
    url: 'http://localhost:5173',
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
