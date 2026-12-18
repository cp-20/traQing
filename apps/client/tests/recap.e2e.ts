import assert from 'node:assert/strict';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { benchmarkUserId, openLocalServer } from '../../server/scripts/recap/local';

// ビルド済みの画面と集計APIを接続する。traQ・画像・フォントへの外部通信は発生させない。
const server = await openLocalServer('recap_bench');
const { sql } = server;
const browser = await chromium.launch();
const dist = join(import.meta.dir, '../dist');
const me = { id: benchmarkUserId, name: 'recap', displayName: '振り返り' };
const metadata: Record<string, unknown> = {
  '/me': me,
  '/users': [
    me,
    ...(await sql`select md5('user' || i)::uuid as id, 'user' || i as name, 'User' || i as "displayName"
    from generate_series(0, 1199) i`),
  ],
  '/channels': await sql`select md5('channel' || i)::uuid as id, 'channel' || i as name, null as "parentId"
    from generate_series(0, 159) i`,
  '/message-stamps':
    await sql`select md5('stamp' || i)::uuid as id, 'stamp' || i as name from generate_series(0, 499) i`,
  '/groups': [],
  '/subscriptions':
    await sql`select md5('channel' || i)::uuid as "channelId", 1 as level from generate_series(0, 79) i`,
};

const open = async (width: number, dark: boolean, directory = dist) => {
  const page = await browser.newPage({
    viewport: { width, height: 900 },
    colorScheme: dark ? 'dark' : 'light',
    timezoneId: 'America/Los_Angeles',
  });
  const calls: string[] = [];
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/*', async (route) => {
    const { hostname, pathname, search } = new URL(route.request().url());
    if (hostname !== 'recap.test') return route.abort();
    if (!pathname.startsWith('/api/')) {
      const file = route.request().isNavigationRequest() ? 'index.html' : pathname;
      return route.fulfill({ path: join(directory, file) });
    }
    const path = pathname.slice(4);
    calls.push(path);
    if (metadata[path]) return route.fulfill({ json: metadata[path] });
    if (path.startsWith('/messages/')) {
      return route.fulfill({
        json: {
          id: path.slice(10),
          userId: me.id,
          channelId: 'test',
          content: '振り返りのテスト投稿',
          createdAt: '2024-06-01T00:00:00Z',
          stamps: [],
        },
      });
    }
    const response = await server.request(path + search);
    if (!response.ok) errors.push(path);
    return route.fulfill({ status: response.status, contentType: 'application/json', body: await response.text() });
  });
  const goto = (path: string) => page.goto(`http://recap.test${path}`);
  return { page, goto, calls, errors };
};

const checkPage = async (width: number, dark: boolean) => {
  const { page, goto, calls, errors } = await open(width, dark);
  const assertWidth = async () => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
  await goto('/your-recap/2024');
  await page.locator('.recap-calendar').waitFor();
  assert.equal(new URL(page.url()).pathname, '/users/recap/recap/2024');
  assert.equal(await page.locator('button.recap-cell').count(), 366);
  await page.locator('.recap-lists a[href^="/stamps/"]').first().waitFor();
  assert.deepEqual(calls.toSorted(), ['/channels', '/me', '/message-stamps', '/recap', '/users']);
  await assertWidth();

  await page.getByText('全体順位', { exact: true }).click();
  await page.getByText('全体1位', { exact: true }).first().waitFor();
  await page.getByText('つけた反応', { exact: true }).click();
  await page.locator('.recap-bar').nth(1).click();
  await page.keyboard.press('ArrowRight');
  assert.equal(await page.locator('.recap-bar').nth(2).getAttribute('data-active'), 'true');
  const leapDay = page.locator('[data-day="59"]');
  assert.match((await leapDay.getAttribute('aria-label')) ?? '', /2月29日 \(木\)/);
  await leapDay.click();
  await page.keyboard.press('ArrowRight');
  assert.equal(await page.locator('[data-day="66"]').getAttribute('aria-pressed'), 'true');
  await page.getByText('平均比順', { exact: true }).click();
  await page.locator('.recap-lists').last().getByText(/倍$/).first().waitFor();
  assert.equal(calls.filter((p) => p === '/recap/comparison').length, 1);

  await page.locator('.recap-highlights').scrollIntoViewIfNeeded();
  await page.locator('.traq-message-card').first().waitFor();
  await page.getByRole('combobox', { name: 'スタンプ名で絞り込む' }).fill('stamp399');
  await page.getByRole('option', { name: 'stamp399' }).click();
  await page.getByText(':stamp399: がついた投稿').waitFor();
  await page.getByRole('button', { name: 'すべて', exact: true }).click();
  await page.getByText('残り7件を見る').click();
  await page.locator('.traq-message-card').nth(9).waitFor();
  await assertWidth();
  await page.getByRole('link', { name: '2023年の振り返り' }).click();
  await page.getByRole('heading', { name: '2023年の振り返り' }).waitFor();
  await page.locator('.recap-calendar').waitFor();
  assert.equal(await page.locator('button.recap-cell').count(), 365);
  await goto('/users/recap/recap/2022');
  await page.getByText('2022年の投稿やリアクションはありません。').waitFor();

  if (width === 360) {
    await page.route('**/api/recap?*', (route) => route.fulfill({ status: 503 }), { times: 1 });
    await goto('/your-recap/2024');
    await page.getByText('再試行').click();
    await page.locator('.recap-calendar').waitFor();
    // Playgroundとランキングの初期期間が合成データの期間に入るようにする。
    await page.clock.setFixedTime(new Date('2024-12-01T10:00:00+09:00'));
    await goto('/playground');
    await page.locator('.traqing-table tbody tr').first().waitFor();
    await goto('/users');
    await page.waitForFunction(() => document.querySelectorAll('a.traqing-ranking-row[href^="/users/"]').length === 60);
    await goto('/subscriptions');
    await page.getByRole('button', { name: 'もっと表示' }).click();
    await page.waitForFunction(() => document.querySelectorAll('.traqing-ranking-row button').length === 40);
    await page.getByText('未読管理', { exact: true }).click();
    await page.waitForFunction(() => document.querySelectorAll('.traqing-ranking-row button').length === 20);
  }
  assert.deepEqual(errors, []);
  await page.close();
  console.log(`ok ${width}px ${dark ? 'dark' : 'light'}`);
};

// 旧画面は全カウントアップの終了、新画面は4つの確定値がDOMに入るまで。各回別のブラウザコンテキストを使う。
const measure = async (directory: string, legacy: boolean) => {
  const times = [];
  for (let i = 0; i < 6; i++) {
    server.forgotCaches();
    const { page, goto, calls, errors } = await open(1440, false, directory);
    await page.addInitScript(
      (selector) => {
        const observer = new MutationObserver(() => {
          if (document.querySelectorAll(selector).length < 4) return;
          performance.mark('recap-totals');
          observer.disconnect();
        });
        observer.observe(document, { childList: true, subtree: true });
      },
      legacy ? 'main .animate-wipe-right' : 'main .recap-total strong',
    );
    await goto('/your-recap/2024');
    await page.waitForFunction(() => performance.getEntriesByName('recap-totals').length > 0);
    await page.locator('a.traqing-ranking-row[href^="/stamps/"]').first().waitFor();
    if (i > 0) times.push(await page.evaluate(() => performance.getEntriesByName('recap-totals')[0].startTime));
    if (i === 0) console.log('API requests', calls.length);
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log(legacy ? 'before' : 'after', 'median ms', times.sort((a, b) => a - b)[2].toFixed(1));
};

try {
  if (process.env.RECAP_BASELINE_DIST) {
    await measure(process.env.RECAP_BASELINE_DIST, true);
    await measure(dist, false);
  }
  await checkPage(360, true);
  await checkPage(390, false);
  await checkPage(1440, false);
  await checkPage(1440, true);
} finally {
  await browser.close();
  await server.close();
}
