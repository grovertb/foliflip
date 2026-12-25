import { defineConfig, devices } from '@playwright/test';

// The others need their own download: pnpm exec playwright install firefox webkit
const browser = process.env.TEST_BROWSER ?? 'chromium';

export default defineConfig({
  testDir: 'tests',
  // WebKit draws without a graphics card: with four at once, frames arrive too late to measure a turn.
  workers: browser === 'webkit' ? 2 : 4,
  fullyParallel: true,
  use: { baseURL: 'http://localhost:4320', screenshot: 'only-on-failure' },
  webServer: [
    { command: 'node examples/web/server.mjs', url: 'http://localhost:4320', reuseExistingServer: true },
    { command: 'node apps/site/server.mjs', url: 'http://localhost:4330', reuseExistingServer: true },
  ],
  projects: [{ name: browser, use: { ...devices[{ chromium: 'Desktop Chrome', firefox: 'Desktop Firefox', webkit: 'Desktop Safari' }[browser]!] } }],
});
