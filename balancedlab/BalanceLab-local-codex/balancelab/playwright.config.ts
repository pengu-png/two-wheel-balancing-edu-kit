import { defineConfig } from '@playwright/test';

const previewPort = Number(process.env.BALANCELAB_TEST_PORT ?? 4175);
const previewUrl = 'http://127.0.0.1:' + previewPort;

export default defineConfig({
  testDir: './tests/browser',
  fullyParallel: true,
  timeout: 60000,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 2,
  reporter: 'list',
  use: { channel: process.env.BALANCELAB_BROWSER_CHANNEL, baseURL: previewUrl, trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: [
    { name: 'desktop', use: { browserName: 'chromium', viewport: { width: 1440, height: 900 } } },
    { name: 'tablet', use: { browserName: 'chromium', viewport: { width: 768, height: 1024 }, hasTouch: true } },
    { name: 'mobile', use: { browserName: 'chromium', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
  ],
  // Test the production bundle on a separate origin; never touch the user's dev data/server.
  webServer: { command: 'node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port ' + previewPort + ' --strictPort', url: previewUrl, reuseExistingServer: false },
});
