import { compareWithHtml } from './compare';
import { apiCalls, expect, open, recordShifts, test, traq } from './fixtures';

test.afterEach(() => traq.behave());

const busy = 'main [role="status"][aria-label="読み込んでいます"]';

test('集計に時間がかかっても、画面はすぐ出て、結果は同じ応答の続きで届く', async ({ page, log }) => {
  const expectStill = await recordShifts(page);
  // ほかのテストが使っていない期間を選び、キャッシュから返らないようにする。
  await traq.slowDatabase(2);
  const started = Date.now();
  await page.goto('/?period=2026-03&bots=1', { waitUntil: 'commit' });
  await expect(page.locator('main h1').first()).toHaveText('ダッシュボード');
  await expect(page.locator(busy).first()).toBeVisible();
  expect(Date.now() - started).toBeLessThan(1500);
  // 結果を待つ間も、画面を操作できる。
  await page.waitForFunction(() => history.scrollRestoration === 'manual');
  await page.keyboard.press('/');
  await expect(page.getByRole('combobox')).toBeFocused();
  await page.keyboard.press('Escape');

  await expect(page.locator('.rows .row').first()).toBeVisible();
  await expect(page.locator(busy)).toHaveCount(0);
  expect(apiCalls(log.requests).filter((url) => !url.startsWith('/api/q/search'))).toEqual([]);
  expect(log.problems).toEqual([]);
  await expectStill(0.02);
});

test('ユーザーのグループとタグが遅れて届いても、下のグラフを押し下げない', async ({ page }) => {
  for (const [width, name] of [
    [1440, 'carol'],
    [390, 'eve'],
  ] as const) {
    await page.setViewportSize({ width, height: 900 });
    await traq.slowDatabase(0.6);
    await page.goto(`/users/${name}?period=2026-05&bots=1`, { waitUntil: 'commit' });
    await expect(page.locator('.profile-chips > .bone')).toBeVisible();
    const before = await page.locator('.activity').boundingBox();
    await expect(page.locator('.profile-chips > .chips').first()).toBeVisible();
    expect((await page.locator('.activity').boundingBox())?.y).toBe(before?.y);
  }
});

test('スクリプトが動く前に続きの結果が届いていても、正しく引き継ぐ', async ({ page, log }, {
  repeatEachIndex,
  retry,
}) => {
  const scripts = Promise.withResolvers<void>();
  await page.route('**/assets/*.js', async (route) => {
    await scripts.promise;
    await route.continue();
  });
  // やり直したときに前回のキャッシュから返らないよう、毎回違う期間を選ぶ。
  const path = `/stamps/iine?period=2026-06-0${1 + repeatEachIndex}..2026-12-0${1 + retry}&bots=1`;
  await traq.slowDatabase(0.6);
  await page.goto(path, { waitUntil: 'commit' });
  await expect(page.locator(busy).first()).toBeVisible();
  // 続きまで届き終わってから、スクリプトを動かす。
  await page.waitForFunction(() => document.querySelectorAll('script:not([src], [type])').length > 3);
  await page.waitForFunction(() =>
    performance.getEntriesByType('navigation').some((entry) => 'responseEnd' in entry && Number(entry.responseEnd) > 0),
  );
  scripts.resolve();
  await expect(page.locator(busy)).toHaveCount(0);
  await page.waitForLoadState('networkidle');
  // 集計が済んだ後に開いたときと、属性まで同じになる。
  expect(await compareWithHtml(page, await (await page.request.get(path)).text())).toBeNull();
  expect(log.problems).toEqual([]);
});

test('続きで届いた投稿に数式があれば、数式用のCSSを投稿より先に送る', async ({ page }, { retry }) => {
  await traq.slowDatabase(0.6);
  const html = await (await page.request.get(`/messages?period=2026-01-0${1 + retry}..2099-12-31&bots=1`)).text();
  expect(html).toContain('class=\\"katex');
  expect(html.split('<style id="katex">')).toHaveLength(2);
  expect(html.indexOf('<style id="katex">')).toBeGreaterThan(html.indexOf('id="payload"'));
  expect(html.indexOf('<style id="katex">')).toBeLessThan(html.indexOf('class=\\"katex'));
});

test('画面の中で移動したときも、結果を待たずに次の画面へ切り替わる', async ({ page }) => {
  // 集計を使わない画面から移る。使う画面だと、サーバーが覚えている結果で足りることがある。
  await open(page, '/tags?period=2026-04&bots=1');
  await traq.slowDatabase(1.5);
  await page.locator('.sidebar').getByRole('link', { name: 'スタンプ' }).click();
  await expect(page).toHaveURL('/stamps?period=2026-04&bots=1', { timeout: 500 });
  await expect(page.locator('main h1').first()).toHaveText('スタンプ', { timeout: 500 });
  await expect(page.locator(busy).first()).toBeVisible();
  await expect(page.locator('.stamp-wall strong').first()).toBeVisible();
});

test('一部のデータだけ取得できないときは、そこにだけ知らせを出し、やり直せる', async ({ page }) => {
  await traq.behave({ failures: { '/users/me/subscriptions': 503 } });
  const response = await open(page, '/subscriptions?period=90d');
  expect(response?.status()).toBe(200);
  await expect(page.locator('main h1').first()).toHaveText('通知管理');
  await expect(page.getByRole('alert')).toContainText('取得できませんでした');
  await traq.behave();
  await page.getByRole('button', { name: '再試行' }).click();
  await expect(page.locator('.rows .row').first()).toBeVisible();
});

test('traQの応答が遅いときも、残りの部分を先に表示する', async ({ page, log }) => {
  await traq.behave({ delays: { '/users/me/subscriptions': 800 } });
  await page.goto('/subscriptions?period=7d', { waitUntil: 'commit' });
  await expect(page.locator(busy).first()).toBeVisible();
  await expect(page.locator('.rows .row').first()).toBeVisible();
  expect(apiCalls(log.requests)).toEqual([]);
});

test('traQが止まっていても、集計済みのデータは見られる', async ({ page }) => {
  await traq.behave({ failures: { '/': 503 } });
  await open(page, '/users?period=2026-05');
  await expect(page.locator('.rows .row').first()).toBeVisible();
});

test.describe('ログインを確かめられないとき', () => {
  test.use({ signedIn: false });
  test('ログアウトとは区別して、つながらないことを伝える', async ({ page, context, baseURL }) => {
    await context.addCookies([{ name: 'traq-auth-token', value: 'never-seen', url: baseURL }]);
    await traq.behave({ failures: { '/users/me': 503 } });
    const response = await page.goto('/');
    expect(response?.status()).toBe(502);
    await expect(page.locator('body')).toContainText('traQに接続できませんでした');
    await expect(page.getByRole('link', { name: 'traQでログイン' })).toHaveCount(0);
  });
});

test.describe('スクリプトが動かないとき', () => {
  test.use({ javaScriptEnabled: false });
  test('集計の結果を読め、リンクで移動できる', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.rows .row').first()).toBeVisible();
    await expect(page.locator('.metric-value').first()).toHaveText(/[\d,]+/);
    await page.locator('.rows a', { hasText: '@alice' }).first().click();
    await expect(page.locator('main h1').first()).toHaveText('アリス');
  });
});
