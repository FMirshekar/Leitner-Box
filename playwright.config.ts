import { defineConfig, devices } from '@playwright/test'

const isWindows = process.platform === 'win32'
const devCommand = isWindows
  ? 'pnpm.cmd dev --host 127.0.0.1 --port 5173 --strictPort'
  : 'pnpm dev --host 127.0.0.1 --port 5173 --strictPort'

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 30_000,
  expect: { timeout: 7_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: 'http://127.0.0.1:5173',
    locale: 'fa-IR',
    timezoneId: 'Asia/Tehran',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
    ...devices['Desktop Chrome'],
  },
  projects: [{ name: 'Microsoft Edge', use: { ...devices['Desktop Edge'], channel: 'msedge' } }],
  webServer: {
    command: devCommand,
    url: 'http://127.0.0.1:5173',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
  outputDir: 'test-results',
})
