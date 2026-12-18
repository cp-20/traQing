import assert from 'node:assert/strict';
import { browser, dist, open, server } from './browser';

const checkPage = async (width: number, dark: boolean) => {
  const { page, goto, calls, errors } = await open(width, dark);
  page.setDefaultTimeout(8000);
  // 2024年を当年として開き、ほかの画面の初期期間も合成データに合わせる。
  await page.clock.setFixedTime(new Date('2024-12-01T10:00:00+09:00'));
  const assertWidth = async () => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
  const { promise, resolve } = Promise.withResolvers<void>();
  await page.route(
    '**/api/recap/comparison?*',
    async (route) => {
      await promise;
      await route.fallback();
    },
    { times: 1 },
  );
  await goto('/your-recap/2024');
  await page.locator('.recap-calendar').waitFor();
  assert.equal(new URL(page.url()).pathname, '/users/recap/recap/2024');
  assert.equal(await page.locator('button.recap-cell').count(), 366);
  await page.locator('.recap-lists a[href^="/stamps/"]').first().waitFor();
  assert.equal(await page.getByText(/年初から現在まで|前年通年/).count(), 0);
  assert.equal(await page.getByText(/^前年比 [−+][\d.,]+%$/).count(), 4);
  assert.equal(await page.getByText('前年と比較', { exact: true }).count(), 0);
  const chartTop = () => page.locator('.recap-charts').evaluate((el) => el.getBoundingClientRect().top);
  const top = await chartTop();
  resolve();
  await page.getByText('全体1位', { exact: true }).first().waitFor();
  assert.equal(await page.getByText(/^全体[\d,]+位$/).count(), 4);
  assert.equal(await chartTop(), top);
  assert.deepEqual(calls.toSorted(), ['/channels', '/me', '/message-stamps', '/recap', '/recap/comparison']);
  await assertWidth();

  const calendar = page.locator('.recap-calendar');
  assert.equal(await calendar.locator('[data-active="true"]').count(), 0);
  const height = await page.locator('.recap-calendar-card').evaluate((el) => el.getBoundingClientRect().height);
  assert.ok(height < (width === 1440 ? 220 : 330));
  const levels = await page.locator('.recap-calendar-footer [data-level]').evaluateAll((cells) =>
    cells.map((cell) => {
      const rgb = getComputedStyle(cell).backgroundColor.match(/\d+/g)?.map(Number);
      if (!rgb) throw new Error('カレンダーの色を取得できません');
      return (rgb[0] + rgb[1] + rgb[2]) / 3;
    }),
  );
  assert.equal(new Set(levels).size, 5);
  assert.ok(levels.every((level, i) => !i || (dark ? level > levels[i - 1] : level < levels[i - 1])));
  assert.ok(dark ? levels[3] < 128 : levels[1] > 200);
  if (process.env.TRACE_SHIFTS) {
    await page.screenshot({ path: `/tmp/traqing-recap-${width}-${dark}.png` });
    await page.locator('.recap-calendar-card').screenshot({ path: `/tmp/traqing-grid-${width}-${dark}.png` });
  }
  await page.getByText('つけた反応', { exact: true }).click();
  await page.locator('.recap-bar').nth(1).click();
  await page.keyboard.press('ArrowRight');
  assert.equal(await page.locator('.recap-bar').nth(2).getAttribute('data-active'), 'true');
  const leapDay = page.locator('[data-day="59"]');
  assert.match((await leapDay.getAttribute('aria-label')) ?? '', /2月29日 \(木\)/);
  await leapDay.hover();
  const box = await leapDay.boundingBox();
  assert.ok(box);
  // 木曜と金曜の2pxの隙間でも2月29日の表示が残る。
  await page.mouse.move(box.x + box.width / 2, box.y + box.height + 1);
  assert.equal(await calendar.locator('.recap-cell:hover').count(), 0);
  assert.equal(await leapDay.getAttribute('data-active'), 'true');
  assert.match(await page.locator('.recap-calendar-footer').innerText(), /2月29日/);
  await page.mouse.move(0, 0);
  assert.equal(await calendar.locator('[data-active="true"]').count(), 0);
  await leapDay.click();
  await page.keyboard.press('ArrowRight');
  assert.equal(await page.locator('[data-day="66"]').getAttribute('aria-pressed'), 'true');
  await leapDay.hover();
  await page.mouse.move(0, 0);
  assert.equal(await page.locator('[data-day="66"]').getAttribute('data-active'), 'true');
  assert.equal(await calendar.locator('button[tabindex="0"]').count(), 1);
  await page.getByText('平均比順', { exact: true }).click();
  await page.locator('.recap-lists').last().getByText(/倍$/).first().waitFor();
  assert.equal(calls.filter((p) => p === '/recap/comparison').length, 1);

  await page.locator('.recap-highlights').scrollIntoViewIfNeeded();
  await page.locator('.traq-markdown').first().waitFor();
  await page.getByRole('combobox', { name: 'スタンプ名で絞り込む' }).fill('stamp399');
  await page.getByRole('option', { name: 'stamp399' }).click();
  await page.getByText(':stamp399: がついた投稿').waitFor();
  await page.getByRole('button', { name: 'すべて', exact: true }).click();
  await page.getByText('残り7件を見る').click();
  await page.locator('.traq-markdown').nth(9).waitFor();
  await assertWidth();
  // 前年の値だけを差し替え、増加・減少・同数・実績なしを同時に確認する。
  await page.route(
    '**/api/recap?*',
    async (route) => {
      const response = await server.request(`/recap${new URL(route.request().url()).search}`);
      const data = await response.json();
      const { messages, characters, given } = data.current;
      const previous = { messages: messages / 2, characters: characters * 2, given, received: 0 };
      await route.fulfill({ json: { ...data, previous } });
    },
    { times: 1 },
  );
  await page.getByRole('link', { name: '2023年の振り返り' }).click();
  await page.getByRole('heading', { name: '2023年の振り返り' }).waitFor();
  await page.locator('.recap-calendar').waitFor();
  assert.equal(await page.locator('button.recap-cell').count(), 365);
  const comparisons = page.locator('.recap-comparison > span:first-child');
  assert.deepEqual(await comparisons.allTextContents(), ['前年比 +100%', '前年比 −50%', '前年比 0%', '前年実績なし']);
  assert.equal(await comparisons.nth(0).locator('.tabler-icon-arrow-up-right').count(), 1);
  assert.equal(await comparisons.nth(1).locator('.tabler-icon-arrow-down-right').count(), 1);
  assert.equal(await comparisons.nth(2).locator('.tabler-icon-arrow-right').count(), 1);
  assert.equal(await comparisons.nth(3).locator('svg').count(), 0);
  const readColors = (elements: Element[]) => elements.map((element) => getComputedStyle(element).color);
  const colors = await comparisons.locator('.recap-change').evaluateAll(readColors);
  assert.equal(new Set(colors).size, 3);
  assert.deepEqual(await comparisons.locator('svg').evaluateAll(readColors), colors);
  await assertWidth();
  await goto('/users/recap/recap/2022');
  await page.getByText('2022年の投稿やリアクションはありません。').waitFor();

  if (width === 360) {
    await page.route('**/api/recap/comparison?*', (route) => route.fulfill({ status: 503 }), { times: 1 });
    await goto('/your-recap/2024');
    await page.getByText('再試行').click();
    await page.getByText('全体1位', { exact: true }).first().waitFor();
    await page.route('**/api/recap?*', (route) => route.fulfill({ status: 503 }), { times: 1 });
    await goto('/your-recap/2024');
    await page.getByText('再試行').click();
    await page.locator('.recap-calendar').waitFor();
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
