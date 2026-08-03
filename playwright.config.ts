import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests/e2e',
  outputDir: './artifacts/playwright',
  timeout: 30_000,
  expect: { timeout: 5_000 },
  fullyParallel: false,
  workers: 1,
  reporter: 'line',
  use: {
    baseURL: 'http://127.0.0.1:4178',
    channel: 'chrome',
    colorScheme: 'light',
    locale: 'zh-CN',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'bun run ui:preview',
    url: 'http://127.0.0.1:4178/preview/',
    reuseExistingServer: true,
    timeout: 120_000,
  },
})
