import type { Page } from '@playwright/test';
import { compareWithHtml } from './compare';
import { apiCalls, dripOrigin, expect, open, recordShifts, test } from './fixtures';

const pages = [
  ['/', 'ダッシュボード'],
  ['/users', 'ユーザー'],
  ['/users?by=received', 'ユーザー'],
  ['/users?by=groups', 'ユーザー'],
  ['/users?sort=rise', 'ユーザー'],
  ['/users/alice', 'アリス'],
  ['/users/BOT_reporter', '定時報告Bot'],
  ['/users/alice/recap/2026', '2026年の振り返り'],
  ['/channels', 'チャンネル'],
  ['/channels?by=subscribers', 'チャンネル'],
  ['/channels?in=team%2FSysAd', 'チャンネル'],
  ['/channels/gps/times/alice', '#gps/times/alice'],
  ['/channels/team/SysAd/とても長い名前のチャンネルで折り返しや省略を確かめる', '#team/SysAd/とても長い'],
  ['/stamps', 'スタンプ'],
  ['/stamps?by=new', 'スタンプ'],
  ['/stamps/iine', ':iine:'],
  ['/stamps/a-very-long-stamp-name-for-layout', ':a-very-long-stamp-name-for-layout:'],
  ['/messages', 'スタンプの多い投稿'],
  ['/messages?stamp=iine', 'スタンプの多い投稿'],
  ['/groups', 'グループ'],
  ['/groups?sort=mine', 'グループ'],
  ['/groups/SysAd', 'SysAd'],
  ['/tags', 'タグ'],
  ['/tags?tag=Rust', 'タグ'],
  ['/subscriptions', '通知管理'],
  ['/playground', 'API'],
  ['/playground?api=stamps&groupBy=message&limit=10', 'API'],
  ['/admin/query-metrics', 'クエリ計測'],
  ['/?period=all&bots=1', 'ダッシュボード'],
  ['/?period=24h', 'ダッシュボード'],
  ['/?period=365d', 'ダッシュボード'],
] as const;

// 動きを付けても、表示がずれないことを確かめる。
test.use({ contextOptions: { reducedMotion: 'no-preference' } });

const scrollThrough = (page: Page) =>
  page.evaluate(async () => {
    for (let top = 0; top < document.documentElement.scrollHeight; top += 500) {
      window.scrollTo(0, top);
      await new Promise((resolve) => setTimeout(resolve, 40));
    }
  });

for (const [path, heading] of pages) {
  test(`${path} を最後まで表示しても、描き直し・ずれ・エラー・余分な通信がない`, async ({ page, log }) => {
    // 1回目は集計に時間がかかり、結果がHTMLの続きで届くことがある。その場合はserial.test.tsで確かめる。
    await page.request.get(path);
    const expectStill = await recordShifts(page);
    const response = await open(page, path);
    expect(response?.status()).toBe(200);
    await expect(page.locator('main h1').first()).toContainText(heading.replace(/^#/, '').split('/').at(-1) ?? '');
    // 最初の描画は、この要素が届くまで待つ。なければHTML全体を待ってしまう。
    await expect(page.locator('#page-header')).toHaveCount(1);
    if (!path.startsWith('/admin')) expect(await compareWithHtml(page, (await response?.text()) ?? '')).toBeNull();
    await scrollThrough(page);
    await page.waitForLoadState('networkidle');

    expect(log.problems).toEqual([]);
    // 途中まで届いたHTMLが描画されると、切れ目の1行がわずかに動くことがある。
    await expectStill(0.0005);
    // 必要なデータはすべてHTMLに入っている。
    expect(apiCalls(log.requests)).toEqual([]);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    // 見出しのアイコンと文字は、同じ行に並ぶ。
    const heights = await page
      .locator('main h2:not(.markdown-body h2)')
      .evaluateAll((items) => items.map((item) => [item.textContent, item.getBoundingClientRect().height] as const));
    expect(heights.filter(([, height]) => height > 48)).toEqual([]);
  });
}

test('スタンプの名前は、どこでもコロンで囲む', async ({ page }) => {
  // 名前だけだと、ふつうの言葉やユーザーのIDと見分けられない。
  const bare = () =>
    page.evaluate(() => {
      const names = ['iine', 'kusa', 'naruhodo', 'party_parrot', 'sushi', 'thinking'];
      const found = new Set<string>();
      let shown = 0;
      for (const item of document.querySelectorAll('body *')) {
        if (item.closest('script, style, .markdown-body')) continue;
        const own = [...item.childNodes].flatMap((node) => (node.nodeType === Node.TEXT_NODE ? node.nodeValue : []));
        // 読み上げる名前も同じにする。
        const texts = [own.join(''), ...['title', 'alt', 'aria-label'].map((name) => item.getAttribute(name))];
        for (const text of texts) {
          for (const name of names) {
            if (!new RegExp(`(?<![\\w-])${name}(?![\\w-])`).test(text ?? '')) continue;
            shown++;
            if (!text?.includes(`:${name}:`)) found.add(`${item.tagName}.${item.className} 「${text}」`);
          }
        }
      }
      return { shown, found: [...found] };
    });
  for (const path of [
    '/',
    '/stamps',
    '/stamps?by=new',
    '/stamps/iine',
    '/users/alice',
    '/users/alice/recap/2026',
    '/messages?stamp=iine',
  ]) {
    await open(page, path);
    const { shown, found } = await bare();
    expect({ path, found }).toEqual({ path, found: [] });
    if (path !== '/') expect(shown).toBeGreaterThan(0);
  }
  await page.getByRole('button', { name: '検索' }).first().click();
  await expect(page.getByRole('dialog').getByRole('combobox')).toBeFocused();
  await page.keyboard.type('iin');
  await expect(page.getByRole('dialog').getByRole('option').first()).toHaveText(/:iine:/);
  expect((await bare()).found).toEqual([]);
});

// ブラウザは途中まで届いたHTMLも描画する。後から届く要素で位置が決まる並べ方があると、ここでずれる。
for (const path of [
  '/',
  '/?period=365d',
  '/users',
  '/channels',
  '/stamps',
  '/users/alice',
  '/subscriptions',
  '/admin/query-metrics',
]) {
  test(`${path} のHTMLが少しずつ届いても、表示がずれない`, async ({ page }) => {
    const expectStill = await recordShifts(page);
    await page.goto(`${dripOrigin}${path}`);
    await expectStill(0.001);
  });
}

// サーバーとブラウザで描画の結果が違うと、開き方によって表示が変わる。
test('画面の中で移動しても、直接開いたときと同じ表示になる', async ({ page }) => {
  test.slow();
  // 速い機械でも、届く前の画面を確かめてしまう間違いに気づけるよう、応答を必ず遅らせる。
  await page.route('**/api/q/**', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 100));
    await route.continue();
  });
  await open(page, '/tags');
  const differences: unknown[] = [];
  for (const [path] of pages) {
    if (path.startsWith('/admin')) continue;
    const html = await (await page.request.get(path)).text();
    await page.evaluate((href) => {
      const link = document.createElement('a');
      link.href = href;
      document.body.append(link);
      link.click();
      link.remove();
    }, path);
    await page.waitForURL(path);
    // 読み込み中の印は、付かない場所もある。印を待たずに、結果が揃って同じになるまで比べる。
    let difference = await compareWithHtml(page, html);
    for (const deadline = Date.now() + 5000; difference && Date.now() < deadline;) {
      await page.waitForTimeout(50);
      difference = await compareWithHtml(page, html);
    }
    if (difference) differences.push([path, difference]);
  }
  expect(differences).toEqual([]);
});
