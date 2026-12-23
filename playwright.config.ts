import { defineConfig, devices } from '@playwright/test';

export const appPort = Number(process.env.E2E_PORT ?? 18080);
export const traqPort = Number(process.env.E2E_TRAQ_PORT ?? 18090);

export default defineConfig({
  testDir: 'tests/e2e',
  outputDir: 'test-results',
  fullyParallel: true,
  timeout: 30_000,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 4 : 6,
  reporter: process.env.CI ? [['github'], ['list']] : [['dot']],
  use: {
    baseURL: `http://127.0.0.1:${appPort}`,
    locale: 'ja-JP',
    // 端末のタイムゾーンによらず、日本時間で表示されることも確かめる。
    timezoneId: 'America/New_York',
    // 位置を調べるテストが、動いている途中を測らないようにする。動きはmotion.test.tsで確かめる。
    contextOptions: { reducedMotion: 'reduce' },
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
      testIgnore: /serial|performance|mobile/,
    },
    {
      name: 'mobile',
      use: { ...devices['Pixel 7'], viewport: { width: 360, height: 780 } },
      testMatch: /pages|mobile/,
    },
    // traQ側の振る舞いを変えるものと時間を測るものは、ほかのテストと重ならないよう最後に1つずつ動かす。
    {
      name: 'serial',
      use: devices['Desktop Chrome'],
      testMatch: /serial|performance/,
      dependencies: ['desktop', 'mobile'],
      fullyParallel: false,
      workers: 1,
    },
  ],
  globalSetup: './tests/e2e/setup.ts',
});
