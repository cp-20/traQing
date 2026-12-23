import type { Page } from '@playwright/test';
import { apiCalls, expect, open, test } from './fixtures';

const mark = (page: Page) => page.evaluate(() => Object.assign(window, { marked: true }));
const isSamePage = (page: Page) => page.evaluate(() => 'marked' in window);

test('ページを読み直さずに画面を移り、URLと題名と現在地を更新する', async ({ page }) => {
  await open(page, '/');
  await mark(page);
  await page.locator('.rows a', { hasText: '@alice' }).first().click();
  await expect(page).toHaveURL('/users/alice');
  await expect(page).toHaveTitle('アリス (@alice) | traQing');
  await expect(page.locator('main h1').first()).toHaveText('アリス');
  await expect(page.locator('.sidebar a[aria-current]')).toHaveText('ユーザー');
  await expect(page.locator('main')).toBeFocused();
  expect(await isSamePage(page)).toBe(true);
});

test('リンクに触れた時点で先読みし、押したときには追加の通信をしない', async ({ page, log }) => {
  await open(page, '/users');
  await page.waitForLoadState('networkidle');
  const link = page.locator('.rows a', { hasText: '@carol' });
  await link.hover();
  await expect.poll(() => apiCalls(log.requests).length).toBeGreaterThan(3);
  const count = () => log.requests.filter((url) => !url.includes('/images/') && !url.includes('/api/files/')).length;
  // 先読みの通信が出そろうまで待つ。waitForLoadStateは、開いたときに1度静かになっていれば待たない。
  let before = -1;
  while (before !== count()) {
    before = count();
    await page.waitForTimeout(500);
  }
  await link.click();
  await expect(page.locator('main h1').first()).toHaveText('キャロル');
  expect(await page.locator('main .bone').count()).toBe(0);
  expect(count()).toBe(before);
  // 先読みで、表示中の画面の題名を書き換えない。
  await expect(page).toHaveTitle(/キャロル/);
});

test('戻ると、読んでいた位置に戻る', async ({ page }) => {
  await open(page, '/');
  const link = page.locator('.rows a', { hasText: '@carol' }).first();
  await link.scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollTo(0, 500));
  await page.waitForTimeout(100);
  await link.click();
  await expect(page.locator('main h1').first()).toHaveText('キャロル');
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await page.goBack();
  await expect(page.locator('main h1').first()).toHaveText('ダッシュボード');
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(500);
  await page.goForward();
  await expect(page.locator('main h1').first()).toHaveText('キャロル');
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
});

test('Ctrlを押しながらのクリックは、ブラウザに任せる', async ({ page, context }) => {
  await open(page, '/');
  const opened = context.waitForEvent('page');
  await page.locator('.sidebar a', { hasText: 'スタンプ' }).click({ modifiers: ['ControlOrMeta'] });
  await expect(await opened).toHaveURL('/stamps');
  await expect(page).toHaveURL('/');
});

test('検索は、大文字と小文字や途中の文字でも見つけ、キーボードだけで開ける', async ({ page }) => {
  await open(page, '/');
  await page.keyboard.press('/');
  const input = page.getByRole('combobox');
  await expect(input).toBeFocused();
  await input.fill('BOB');
  await expect(page.getByRole('option').first()).toContainText('@Bob');
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('option').nth(1)).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL('/users/Bob');
  await expect(page.locator('dialog[open]')).toHaveCount(0);

  await page.keyboard.press('Control+k');
  await input.fill('該当なし');
  await expect(page.getByText('見つかりませんでした')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog[open]')).toHaveCount(0);
});

test('大文字と小文字の違うURLは、正式な表記へ転送する', async ({ page }) => {
  const redirects = {
    '/users/ALICE?period=7d&bots=1': '/users/alice?period=7d&bots=1',
    '/users/bob/recap/2026': '/users/Bob/recap/2026',
    '/channels/GPS/Times/BOB': '/channels/gps/times/Bob',
    '/stamps/otsukare': '/stamps/Otsukare',
    '/groups/sysad': '/groups/SysAd',
    '/your-recap/2026': '/users/alice/recap/2026',
  };
  for (const [from, to] of Object.entries(redirects)) {
    const response = await page.request.get(from, { maxRedirects: 0 });
    expect([from, response.status(), response.headers().location]).toEqual([from, 302, to]);
  }
});

test('ないものは404にし、画面からホームへ戻れる', async ({ page }) => {
  for (const path of [
    '/nothing',
    '/users/nobody',
    '/channels/general/nothing',
    '/stamps/nothing',
    '/users/alice/recap/20x6',
  ]) {
    const response = await page.goto(path);
    expect([path, response?.status()]).toEqual([path, 404]);
    await expect(page.locator('main h1')).toContainText(/見つかりません|ありません/);
  }
  await page.waitForFunction(() => history.scrollRestoration === 'manual');
  await page.locator('main').getByRole('link', { name: 'ダッシュボード' }).click();
  await expect(page.locator('main h1').first()).toHaveText('ダッシュボード');
});

test('順位の一覧は、ページを送って最後まで見られる', async ({ page }) => {
  await open(page, '/messages?period=365d&bots=0');
  await expect(page.locator('.posts .rank').first()).toHaveText('1');
  await page.getByRole('button', { name: '次のページ' }).click();
  await expect(page).toHaveURL(/page=2/);
  await expect(page.locator('.posts .rank').first()).toHaveText('13');
  await page.reload();
  await expect(page.locator('.posts .rank').first()).toHaveText('13');
  // 期間を変えたら先頭のページに戻す。
  await page.waitForFunction(() => history.scrollRestoration === 'manual');
  await page.locator('.period-button').click();
  await page.getByRole('button', { name: '全期間' }).click();
  await expect(page).not.toHaveURL(/page=/);
  await expect(page.locator('.posts .rank').first()).toHaveText('1');
});

test('配色を選ぶとすぐ変わり、次に開いたときは最初からその配色になる', async ({ page }) => {
  await open(page, '/');
  const background = () => page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
  const light = await background();
  await page.locator('.sidebar').getByRole('radio', { name: 'ダーク' }).check();
  await expect.poll(background).not.toBe(light);
  const html = await (await page.goto('/users'))?.text();
  expect(html).toContain('<html lang="ja" data-theme="dark">');
});

test('絞り込みに指定した名前がないときは、読み直しを勧めない', async ({ page }) => {
  await open(page, '/messages?channel=no/such/channel');
  await expect(page.locator('main .notice')).toHaveText('見つかりませんでした');
  await expect(page.getByRole('button', { name: '再試行' })).toHaveCount(0);
  await page.getByRole('button', { name: 'no/such/channelの絞り込みを解除' }).click();
  await expect(page.locator('.posts .post').first()).toBeVisible();
});
