import type { Page } from '@playwright/test';
import { expect, test, traq } from './fixtures';

// 遅い端末と回線で開いたときの速さ。値は手元の実測より緩く、大きく悪くなったときだけ失敗する。
const budget = { fcp: 1500, lcp: 2000, cls: 0.001, tbt: 300, inp: 400 };
// 圧縮後のバイト数。実行する環境で変わらないため、厳しくする。
const sizes = { html: 40_000, script: 40_000 };

test.use({ contextOptions: { reducedMotion: 'no-preference' } });

type Vitals = { fcp: number; lcp: number; cls: number; tbt: number; inp: number };

const observe = (page: Page) =>
  page.addInitScript(() => {
    const vitals = { fcp: 0, lcp: 0, cls: 0, tbt: 0, inp: 0 };
    Object.assign(window, { vitals });
    const on = (type: string, handle: (entry: PerformanceEntry & Record<string, number>) => void, options = {}) =>
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) handle(entry as PerformanceEntry & Record<string, number>);
      }).observe({ type, buffered: true, ...options });
    on('paint', (entry) => {
      if (entry.name === 'first-contentful-paint') vitals.fcp = entry.startTime;
    });
    on('largest-contentful-paint', (entry) => {
      vitals.lcp = entry.startTime;
    });
    on('layout-shift', (entry) => {
      if (!entry.hadRecentInput) vitals.cls += entry.value ?? 0;
    });
    // 最初の描画より前の処理は、操作を待たせないので数えない。
    on('longtask', (entry) => {
      const [paint] = performance.getEntriesByName('first-contentful-paint');
      if (!paint || entry.startTime >= paint.startTime) vitals.tbt += Math.max(0, entry.duration - 50);
    });
    on(
      'event',
      (entry) => {
        if (entry.interactionId) vitals.inp = Math.max(vitals.inp, entry.duration);
      },
      { durationThreshold: 16 },
    );
  });

const read = (page: Page) => page.evaluate(() => (window as unknown as { vitals: Vitals }).vitals);

// 同じマシンのほかの処理で遅くなることがあるため、3回のうち1回でも収まればよい。
test.describe.configure({ retries: 2 });

for (const path of ['/', '/users/Bob', '/channels/gps/times/alice', '/messages', '/users/Bob/recap/2026']) {
  test(`${path} が、遅い端末と回線でもすぐ表示され、操作に応える`, async ({ page, context }) => {
    // 集計のキャッシュがある状態で測る。
    await page.request.get(path);
    await observe(page);
    const session = await context.newCDPSession(page);
    await session.send('Network.enable');
    await session.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 150,
      downloadThroughput: (1.6 * 1024 * 1024) / 8,
      uploadThroughput: (750 * 1024) / 8,
    });
    await session.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    const bytes = new Map<string, number>();
    const urls = new Map<string, string>();
    session.on('Network.responseReceived', ({ requestId, response }) =>
      urls.set(requestId, new URL(response.url).pathname),
    );
    session.on('Network.loadingFinished', ({ requestId, encodedDataLength }) => {
      bytes.set(urls.get(requestId) ?? '', encodedDataLength);
    });

    const response = await page.goto(path, { waitUntil: 'load' });
    await page.waitForFunction(() => history.scrollRestoration === 'manual');
    const loaded = await read(page);
    // 最初に動かすのに必要なスクリプト。手が空いてから読み込む、ほかの画面の分は含めない。
    const html = (await response?.text()) ?? '';
    const scripts = [...html.matchAll(/<link rel="modulepreload" href="([^"]+)"/g)].map(([, src = '']) => src);
    expect(scripts.length).toBeGreaterThan(1);
    await expect.poll(() => scripts.every((script) => bytes.has(script))).toBe(true);
    const sum = (paths: string[]) => paths.reduce((total, name) => total + (bytes.get(name) ?? 0), 0);
    await page.locator('.period-button, main .segmented label').first().click();
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    const { inp } = await read(page);
    const result = { ...loaded, inp, html: sum([path]), script: sum(scripts) };
    test.info().annotations.push({ type: 'vitals', description: JSON.stringify(result) });
    console.log(
      path,
      JSON.stringify(result, (_, value) => (typeof value === 'number' ? Math.round(value * 1000) / 1000 : value)),
    );
    for (const [name, limit] of Object.entries({ ...budget, ...sizes })) {
      expect.soft(result[name as keyof typeof result], name).toBeLessThanOrEqual(limit);
    }
    expect(result.lcp).toBeGreaterThan(0);
  });
}

test.afterAll(() => traq.behave());
