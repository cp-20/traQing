import assert from 'node:assert/strict';
import { browser, dist, open, server } from './browser';

const date = new Date('2024-12-01T10:00:00+09:00');

const checkDashboard = async (width: number) => {
  const { page, goto, calls, errors, requests } = await open(width, false);
  page.setDefaultTimeout(6000);
  await page.clock.setFixedTime(date);
  await goto('/');
  await page.waitForLoadState('networkidle');
  assert.equal(calls.filter((p) => p === '/me').length, 1);
  assert.equal(
    calls.some((p) => p.startsWith('/messages/')),
    false,
  );
  assert.equal(await page.locator('main canvas').count(), 0);
  const avatar = page.locator('main img[width="56"]').first();
  const src = await avatar.evaluate((el: HTMLImageElement) => el.currentSrc);
  assert.equal(new URL(src).searchParams.get('width'), '64');
  assert.deepEqual(requests, [...new Set(requests)]);
  await page.getByRole('button', { name: /過去7日間/ }).click();
  await page.locator('.mantine-DatePicker-day').first().waitFor();
  await page.getByText('先月', { exact: true }).click();
  const start = requests.length;
  await page.getByRole('button', { name: '変更', exact: true }).click();
  await page.getByRole('button', { name: /先月/ }).waitFor();
  await page.waitForLoadState('networkidle');
  const changed = requests.slice(start);
  assert.ok(changed.some((path) => path.startsWith('/messages?')));
  assert.deepEqual(changed, [...new Set(changed)]);
  await page.getByRole('heading', { name: 'リアルタイム' }).scrollIntoViewIfNeeded();
  await page.locator('main canvas').first().waitFor({ state: 'attached' });
  await page.locator('main .traq-markdown strong').first().waitFor({ state: 'attached' });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
  if (width === 1440) {
    await page.locator('a.traqing-sidebar-nav-link[href="/users"]').click();
    await page.getByPlaceholder('ユーザー名', { exact: true }).fill('user1199');
    await page.locator('a.traqing-search-row[href="/users/user1199"]').click();
    // 同じ表示名が検索結果にもあるため、詳細画面への遷移を待ってから戻る。
    await page.waitForURL('**/users/user1199');
    await page.locator('main').getByText('User1199', { exact: true }).first().waitFor();
    await page.goBack();
    await page.waitForURL('**/users');
    await page.getByPlaceholder('ユーザー名', { exact: true }).waitFor();
    assert.equal(calls.filter((p) => p === '/users').length, 1);
  }
  assert.deepEqual(errors, []);
  await page.close();
  console.log(`ok ${width}px 期間変更、画面下のグラフと投稿`);
};

const checkMobileChart = async () => {
  const { page, goto, requests, errors } = await open(390, false);
  page.setDefaultTimeout(6000);
  await page.clock.setFixedTime(date);
  // 上段の投稿ランキングを保留しても、下段のスタンプ集計は並行して完了する。
  const { promise, resolve } = Promise.withResolvers<void>();
  await page.route(
    '**/api/messages?*',
    async (route) => {
      await promise;
      await route.fallback();
    },
    { times: 1 },
  );
  const search = page.getByPlaceholder('ユーザー名', { exact: true });
  try {
    const stamps = page.waitForResponse('**/api/stamps?*');
    await goto('/users');
    await stamps;
    await page.locator('.traqing-ranking-loading').first().waitFor();
    assert.equal(await search.isVisible(), false);
  } finally {
    resolve();
  }
  await search.waitFor();
  await page.waitForLoadState('networkidle');
  const series = () => requests.filter((path) => path.startsWith('/messages?') && path.includes('groupBy=day'));
  assert.equal(series().length, 0);
  await page.evaluate(() => window.scrollBy(0, 850));
  await page.locator('main canvas').waitFor({ state: 'attached' });
  await page.waitForLoadState('networkidle');
  assert.equal(series().length, 10);
  assert.deepEqual(errors, []);
  await page.close();
  console.log('ok 集計の並行取得、検索欄の表示、スクロール後に上位10人のグラフを取得');
};

const checkPlaygroundFilters = async () => {
  const { page, goto, calls, errors } = await open(1440, false);
  page.setDefaultTimeout(6000);
  await page.clock.setFixedTime(date);
  await goto('/playground');
  await page.locator('.traqing-table tbody tr').first().waitFor();
  assert.equal(calls.filter((p) => p === '/users' || p === '/channels').length, 0);
  const user = page.getByPlaceholder('ユーザー名を入力');
  await user.fill('user119');
  await page.locator('.user-select-button[title="user1199"]').click();
  const channel = page.getByPlaceholder('チャンネル名を入力');
  await channel.fill('channel15');
  await page.locator('.channel-select-button[title="channel159"]').click();
  await page.waitForLoadState('networkidle');
  assert.equal(calls.filter((p) => p === '/users').length, 1);
  assert.equal(calls.filter((p) => p === '/channels').length, 1);
  await page.reload();
  await page.waitForLoadState('networkidle');
  assert.equal(await user.inputValue(), 'user1199');
  assert.equal(await channel.inputValue(), 'channel159');
  assert.deepEqual(errors, []);
  await page.close();
  console.log('ok 検索候補の遅延取得とURLからの復元');
};

const checkPlayground = async () => {
  const { page, goto, calls, errors } = await open(1440, false);
  page.setDefaultTimeout(8000);
  await page.clock.setFixedTime(date);
  await goto('/playground?apiKind=stamps&groupByKind=message&limit=100');
  await page.waitForLoadState('networkidle');
  assert.deepEqual(errors, []);
  assert.equal(calls.filter((p) => p === '/messages').length, 0);
  assert.equal(calls.filter((p) => p === '/stamps').length, 1);
  const rows = page.locator('.traqing-table tbody tr');
  assert.equal(await rows.count(), 100);
  const before = calls.filter((p) => p.startsWith('/messages/')).length;
  assert.ok(before < 10, `初期表示で投稿本文を${before}件取得`);
  await rows.last().scrollIntoViewIfNeeded();
  await rows.last().locator('.traq-markdown strong').waitFor();
  assert.deepEqual(errors, []);
  await page.close();
  console.log('ok プレイグラウンドの100件中、初期表示の本文は', before);
};

const checkRouteRequests = async () => {
  const routes = [
    ['/tags', 'TagOverviewPage', '/tag-ranking', '.traqing-ranking-row:has-text("tag0")'],
    ['/groups', 'GroupOverviewPage', '/group-ranking', 'a.traqing-ranking-row[href="/groups/team"]'],
    ['/admin/query-metrics', 'QueryMetricsPage', '/admin/query-metrics', '.traqing-query-histogram-row'],
  ] as const;
  for (const [path, chunk, api, result] of routes) {
    const { page, goto, calls, errors, requests } = await open(390, false);
    page.setDefaultTimeout(5000);
    const { promise, resolve } = Promise.withResolvers<void>();
    const script = `**/assets/${chunk}-*.js`;
    await page.route(script, async (route) => {
      await promise;
      await route.fallback();
    });
    try {
      // 画面用のJSを受信する前に、初期集計も開始していることを確認する。
      await Promise.all([page.waitForRequest(script), page.waitForRequest(`**/api${api}?*`), goto(path)]);
    } finally {
      resolve();
    }
    await page.locator(`main ${result}`).first().waitFor();
    await page.waitForLoadState('networkidle');
    assert.equal(calls.filter((p) => p === api).length, 1);
    if (path === '/admin/query-metrics') {
      for (const order of ['desc', 'asc']) {
        const response = page.waitForResponse((r) => new URL(r.url()).pathname === `/api${api}`);
        await page.getByRole('button', { name: '回数' }).click();
        await response;
        const params = new URLSearchParams(requests.at(-1)?.split('?')[1]);
        assert.equal(params.get('sortBy'), 'count');
        assert.equal(params.get('order'), order);
      }
    }
    assert.deepEqual(errors, []);
    await page.close();
    console.log('ok 画面のJSと並行して集計', path);
  }
};

const checkPages = async () => {
  const { page, goto, errors } = await open(1280, true);
  page.setDefaultTimeout(6000);
  await page.clock.setFixedTime(date);
  const pages = [
    ['/groups', 'team'],
    ['/groups/team', 'グループ内投稿数ランキング'],
    ['/tags', 'タグランキング'],
    ['/users/user0', 'User0'],
    ['/channels/channel0', 'channel0'],
    ['/stamps/stamp0', ':stamp0:'],
    ['/admin/query-metrics', '総時間が大きいクエリ'],
    ['/unknown', 'というページは見つかりませんでした'],
  ];
  for (const [path, title] of pages) {
    await goto(path);
    await page.waitForLoadState('networkidle');
    assert.deepEqual(errors, [], path);
    assert.ok((await page.locator('main').innerText()).includes(title), path);
    console.log('ok', path);
  }
  await page.route('**/api/me', (route) => route.fulfill({ status: 401 }));
  await goto('/');
  await page.getByRole('button', { name: 'traQで認証する' }).waitFor();
  await page.close();
  console.log('ok 未ログイン');
};

const checkMarkdown = async () => {
  const samples = [
    ['~~~javascript\nconst number = 42;\n~~~', 'code.lang-javascript .hljs-keyword', 300_000],
    ['~~~haskell\nmodule Main where\nmain = print 42\n~~~', 'code.lang-haskell .hljs-keyword', 470_000],
    ['~~~sqf\nif (true) then {hint "test"};\n~~~', 'code.lang-sqf .hljs-keyword', 560_000],
    ['~~~\ndef add(x, y):\n    return x + y\n~~~', 'code .hljs-keyword', 470_000],
    ['数式 $x^2$ と本文', '.katex .katex-html', 340_000],
  ] as const;
  for (const [content, selector, budget] of samples) {
    const { page, goto, errors, scriptBytes } = await open(390, true, dist, content);
    page.setDefaultTimeout(6000);
    await page.clock.setFixedTime(date);
    await goto('/messages');
    await page.locator(`.traq-markdown ${selector}`).first().waitFor();
    await page.waitForLoadState('networkidle');
    const bytes = await scriptBytes();
    assert.ok(bytes > 0 && bytes < budget, `${selector} 初期JS ${bytes}バイト`);
    assert.deepEqual(errors, []);
    await page.close();
    console.log('ok', selector, 'JS gzip', bytes);
  }
};

const checkUrlCase = async () => {
  const cases = [
    ['/users/USER1199?a=B#C', '@user1199', '/users/user1199?a=B#C'],
    ['/Users/Recap', '@recap', '/users/recap'],
    ['/users/RECAP/Recap/2024', '@recap', '/users/recap/recap/2024'],
    ['/channels/CHANNEL1', 'channel1', '/channels/channel1'],
    ['/stamps/STAMP1', 'stamp1', '/stamps/stamp1'],
    ['/groups/TEAM', '@team', '/groups/team'],
  ];
  for (const [path, name, canonical] of cases) {
    const { page, goto, errors } = await open(1440, false);
    page.setDefaultTimeout(6000);
    await page.clock.setFixedTime(date);
    await goto(path);
    await page.waitForURL(`http://recap.test${canonical}`);
    // 履歴を増やさず置き換える (about:blankと合わせて2件)。
    assert.equal(await page.evaluate(() => history.length), 2);
    await page.locator('main').getByText(name).first().waitFor();
    const section = `/${path.split('/')[1].toLowerCase()}`;
    await page.locator(`a.traqing-sidebar-nav-link[href="${section}"][data-active]`).waitFor();
    assert.deepEqual(errors, []);
    await page.close();
    console.log('ok', path);
  }
};

try {
  await checkUrlCase();
  await checkRouteRequests();
  await checkPlaygroundFilters();
  await checkPlayground();
  await checkDashboard(1440);
  await checkDashboard(390);
  await checkMarkdown();
  await checkMobileChart();
  await checkPages();
} finally {
  await browser.close();
  await server.close();
}
