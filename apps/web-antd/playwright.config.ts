import process from 'node:process';

import { defineConfig, devices } from '@playwright/test';

// Only a standalone compatibility check may opt into the installed Chrome.
// Even the "chromium" channel would bypass Playwright's bundled headless shell.
const channel = process.env.NG_PLAYWRIGHT_CHANNEL;
if (channel && channel !== 'chrome') {
  throw new Error(
    'NG_PLAYWRIGHT_CHANNEL only accepts chrome for compatibility tests',
  );
}
if (
  process.env.PW_TEST_CONNECT_WS_ENDPOINT ||
  process.env.PW_TEST_REUSE_CONTEXT ||
  process.env.PWDEBUG
) {
  throw new Error('Gateway tests require an isolated, local headless browser');
}

export default defineConfig({
  testDir: './tests/e2e',
  outputDir: './node_modules/.e2e/results',
  timeout: 90_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: !!process.env.CI,
  reporter: 'list',
  use: {
    actionTimeout: 10_000,
    ...devices['Desktop Chrome'],
    browserName: 'chromium',
    headless: true,
    ...(channel ? { channel } : {}),
    locale: 'zh-CN',
    screenshot: 'only-on-failure',
    // Authentication requests contain ephemeral credentials; do not record them.
    trace: 'off',
  },
});
