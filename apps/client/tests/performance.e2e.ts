import assert from 'node:assert/strict';
import { browser, dist, open, server } from './browser';

// ページを開いて最初の主要データがDOMに入るまでを測る。操作によるシフトは含めない。
const pages = {
  '/': '.traqing-stat-value.tabular-nums:not(:empty):not(:has(*))',
  '/your-recap/2024': '.recap-total strong',
  '/users': 'a.traqing-ranking-row[href^="/users/"]',
  '/channels': 'a.traqing-ranking-row[href^="/channels/"]:has(img)',
  '/stamps': 'a.traqing-ranking-row[href^="/stamps/"]',
  '/messages': '.traq-markdown',
  '/subscriptions': '.traqing-ranking-row button',
  '/users/recap': '.traqing-stat-value:not(:empty):not(:has(*))',
  '/channels/channel0': '.traqing-stat-value:not(:empty):not(:has(*))',
  '/stamps/stamp0': '.traqing-stat-value:not(:empty):not(:has(*))',
  '/playground': '.traqing-table tbody tr',
  '/groups': 'a.traqing-ranking-row[href="/groups/team"]',
  '/groups/team': 'a.traqing-ranking-row[href="/users/recap"]',
  '/tags': '.traqing-ranking-row:has(.traqing-ranking-meter-fill)',
  '/admin/query-metrics': 'tbody tr .traqing-query-histogram-row',
};

type Shift = PerformanceEntry & {
  value: number;
  hadRecentInput: boolean;
  sources: { node?: Element }[];
};

// 本文の長さとリアクションの行数が異なり、2番目の投稿が最初に届くケース。
const variablePosts = [
  { content: '短い投稿です', reactions: 4, delay: 120 },
  {
    content:
      '参加希望者の皆さんへ\n\n次のミーティングでは企画の案を出し合いましょう。\n各自で候補を2つ考えてきてください。',
    reactions: 8,
    delay: 0,
  },
  {
    content:
      '## 今日の活動\n新機能を公開しました。\n\n- 期間ごとのグラフ表示\n- チャンネル別に投稿を集計\n- 今年の振り返り',
    reactions: 5,
    delay: 60,
  },
];
const richPosts = process.env.PERF_RICH_POSTS === '1';
const sparse = process.env.PERF_SPARSE_RANKINGS === '1';
const rankingPages = ['/', '/users', '/channels', '/stamps', '/users/recap', '/channels/channel0'];

const measure = async (path: string, selector: string, width: number, directory: string) => {
  const { page, goto, calls, errors, requests, scriptBytes } = await open(
    width,
    false,
    directory,
    richPosts ? variablePosts : undefined,
  );
  await page.route('**/api/**', async (route) => {
    await Bun.sleep(150);
    if (sparse) {
      // 上限より少ない行が返る期間を再現する。グラフの日別データは全件返す。
      const url = new URL(route.request().url());
      const groupBy = url.searchParams.get('groupBy');
      if (
        ['/api/messages', '/api/stamps'].includes(url.pathname) &&
        groupBy &&
        ['user', 'messageUser', 'channel', 'stamp'].includes(groupBy)
      ) {
        url.searchParams.set('limit', '1');
        return route.fallback({ url: url.href });
      }
    }
    await route.fallback();
  });
  await page.addInitScript((selector) => {
    // Playwrightのclockはperformanceも置き換えるため、Dateだけ合成データの期間に合わせる。
    const now = Date.parse('2024-12-01T10:00:00+09:00');
    window.Date = new Proxy(Date, {
      construct: (target, args) => Reflect.construct(target, args.length ? args : [now]),
      get: (target, key) => (key === 'now' ? () => now : Reflect.get(target, key)),
    });
    const observer = new MutationObserver(() => {
      if (!document.querySelector(`main ${selector}`)) return;
      performance.mark('ready');
      observer.disconnect();
    });
    observer.observe(document, { childList: true, subtree: true, attributeFilter: ['href', 'src'] });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as Shift[]) {
        if (entry.hadRecentInput) continue;
        const source = entry.sources[0]?.node;
        performance.mark('shift', {
          startTime: entry.startTime,
          detail: { value: entry.value, source: source?.getAttribute?.('class') || source?.nodeName },
        });
      }
    }).observe({ type: 'layout-shift', buffered: true });
  }, selector);
  try {
    await goto(path);
    // 通信の静止だけでは、Reactの描画や画面内に入った行の追加取得が終わったとは限らない。
    await page.locator(`main ${selector}`).first().waitFor({ state: 'attached', timeout: 10_000 });
    await page.waitForLoadState('networkidle');
    assert.deepEqual(errors, [], path);
    const { ready, shifts, overflow, supportCLS, calendar } = await page.evaluate(() => ({
      supportCLS: PerformanceObserver.supportedEntryTypes.includes('layout-shift'),
      calendar: document.querySelector('.recap-calendar')?.closest('section')?.offsetHeight ?? 0,
      ready: performance.getEntriesByName('ready')[0]?.startTime,
      shifts: (performance.getEntriesByName('shift') as PerformanceMark[]).map((m) => ({
        t: m.startTime,
        ...m.detail,
      })),
      overflow: document.documentElement.scrollWidth - innerWidth,
    }));
    assert.ok(supportCLS, 'LayoutShiftが必要です');
    assert.ok(ready, `${path} ${selector}`);
    // CLSは間隔が1秒未満で最長5秒のセッションごとの合計の最大値。
    let cls = 0;
    let sum = 0;
    let start = 0;
    let last = 0;
    for (const { t, value } of shifts) {
      if (!sum || t - start >= 5000 || t - last >= 1000) {
        start = t;
        sum = 0;
      }
      last = t;
      sum += value;
      cls = Math.max(cls, sum);
    }
    const gzip = await scriptBytes();
    assert.ok(gzip);
    if (process.env.TRACE_SHIFTS) {
      console.log(
        path,
        width,
        overflow,
        shifts.map(({ value, source }) => [value.toFixed(5), source]),
        calls.length,
      );
      await page.screenshot({ path: `/tmp/traqing-${width}-${path.replaceAll('/', '_')}.png` });
    }
    if (directory === dist) {
      assert.equal(overflow, 0, `${path} ${width}px 画面外へのはみ出し`);
      assert.equal(await page.locator('.traqing-ranking-loading').count(), 0, `${path} ${width}px ランキング未表示`);
      const hidden = await page
        .locator('main section, main h2, main .traqing-search-list, main .traqing-ranking-row, main canvas')
        .evaluateAll((elements) =>
          elements.filter((el) => !el.checkVisibility({ visibilityProperty: true })).map((el) => el.nodeName),
        );
      assert.deepEqual(hidden, [], `${path} ${width}px 読み込み後に非表示のままの要素`);
      const duplicates = requests.filter((r, i) => requests.indexOf(r) !== i);
      assert.deepEqual(duplicates, [], `${path} ${width}px 同一APIの二重取得 ${duplicates.join(', ')}`);
    }
    return { ready, cls, calendar, requests: calls.length, gzip };
  } catch (error) {
    console.error(path, width, directory, calls.length, errors, (await page.locator('body').innerText()).slice(0, 240));
    throw error;
  } finally {
    await page.close();
  }
};

const baseline = process.env.PERF_BASELINE_DIST;
const trials = baseline ? 5 : 1;
try {
  for (const [path, selector] of Object.entries(pages)) {
    if (sparse && !rankingPages.includes(path)) continue;
    if (richPosts && path !== '/messages') continue;
    if (process.env.PERF_PATH && !process.env.PERF_PATH.split(',').includes(path)) continue;
    for (const width of [1440, 390]) {
      const builds = (baseline ? [baseline, dist] : [dist]).map((directory) => ({
        directory,
        results: [] as Awaited<ReturnType<typeof measure>>[],
      }));
      // 各ビルドの初回を除き、計測する順番を毎回入れ替えて比較する。
      for (let i = baseline ? -1 : 0; i < trials; i++) {
        for (const { directory, results } of i % 2 ? builds.toReversed() : builds) {
          const result = await measure(path, selector, width, directory);
          if (i >= 0) results.push(result);
        }
      }
      for (const { directory, results } of builds) {
        const median = (key: keyof (typeof results)[number]) =>
          results.map((r) => r[key]).sort((a, b) => a - b)[Math.floor(trials / 2)];
        console.log(
          directory === dist ? 'after' : 'before',
          path,
          width,
          'ms',
          median('ready').toFixed(0),
          'CLS',
          median('cls').toFixed(5),
          'JS gzip',
          median('gzip'),
          'API',
          median('requests'),
          ...(median('calendar') ? ['calendar px', median('calendar')] : []),
        );
        if (directory === dist) {
          // 実行環境に依存するミリ秒には閾値を設けず、レイアウトと初期取得量を検証する。
          assert.ok(median('cls') < (richPosts ? 0.04 : 0.01), `${path} ${width}px CLS`);
          const budget =
            path === '/channels/channel0' ||
            path === '/stamps/stamp0' ||
            (sparse && (path === '/' || path === '/users/recap'))
              ? 320_000
              : path === '/' || path.startsWith('/your-recap/')
                ? 210_000
                : 260_000;
          assert.ok(median('gzip') < budget, `${path} ${width}px 初期JSが${budget}バイト以上`);
        }
      }
    }
  }
} finally {
  await browser.close();
  await server.close();
}
