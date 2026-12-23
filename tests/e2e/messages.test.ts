import type { Page } from '@playwright/test';
import { expect, open, test, traq } from './fixtures';

const shown = async (page: Page, key: string) => {
  const { posts } = await traq.world();
  const post = page.locator('.post').filter({ has: page.locator(`.post-link[href$="${posts[key]}"]`) });
  await post.scrollIntoViewIfNeeded();
  return post;
};

test.beforeEach(({ page }) => open(page, '/messages'));

test('投稿を本家と同じ構成で表示する', async ({ page }) => {
  const post = await shown(page, 'quoteImage');
  await expect(post.locator('.message-display-name').first()).toHaveText('ボブ・ザ・ビルダー');
  // 編集した投稿は、編集した日時と印を出す。
  await expect(post.locator('.post-link')).toHaveAttribute('title', /に投稿$/);
  await expect(post.locator('.post-link svg')).toHaveCount(2);
  await expect(post.locator('.message-stamps a').first()).toHaveAttribute('href', /^\/stamps\//);
});

test('投稿のどこを押してもtraQで開き、中のリンクはそのまま使える', async ({ page, context }) => {
  // 外へのリンクを、文章の中にばらまかない。
  await expect(page.getByText('メッセージへ')).toHaveCount(0);
  await expect(page.getByText('引用メッセージを表示')).toHaveCount(0);
  const post = await shown(page, 'quoteImage');
  const { posts } = await traq.world();
  const box = await post.boundingBox();
  const opened = context.waitForEvent('page');
  await page.mouse.click((box?.x ?? 0) + 8, (box?.y ?? 0) + (box?.height ?? 0) / 2);
  expect((await opened).url()).toBe(`${traq.origin}/messages/${posts.quoteImage}`);
  await post.locator('.message-stamps a').first().click();
  await expect(page).toHaveURL(/\/stamps\//);
});

test('引き継ぎを後回しにした投稿も、触れた瞬間から操作できる', async ({ page }) => {
  // 手が空くのを待つ処理を止め、触れたときだけ引き継がれるようにする。
  await page.addInitScript(() => Object.assign(window, { requestIdleCallback: () => 0 }));
  await open(page, '/messages');
  await (await shown(page, 'single')).locator('.file-image').click();
  await expect(page.locator('.viewer')).toBeVisible();
});

test('引用の画像と、引用の引用を表示する', async ({ page }) => {
  const post = await shown(page, 'quoteImage');
  const quotes = post.locator('.clip > .quote');
  await expect(quotes).toHaveCount(2);
  const image = quotes.nth(0).locator('.file-summary-image img');
  await image.scrollIntoViewIfNeeded();
  await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBe(360);

  const nested = quotes.nth(1);
  await expect(nested).toContainText('これを引用します');
  await expect(nested.locator('.quote')).toContainText('引用の一番奥にある投稿です');
});

test('Markdownを本家と同じように表示する', async ({ page }) => {
  const post = await shown(page, 'rich');
  const body = post.locator('.markdown-body').first();
  await expect(body.locator('h1')).toHaveText('見出し');
  await expect(body.locator('strong')).toHaveText('強調');
  await expect(body.locator('blockquote')).toContainText('引用文');
  await expect(body.locator('td').first()).toHaveText('a');
  await expect(body.locator('.katex').first()).toBeVisible();
  // 数式用のCSSはHTMLに入っていて、あとから読み込まない。
  await expect(page.locator('style#katex')).toHaveCount(1);
  await expect(page.locator('link#katex')).toHaveCount(0);
  // 構文に色がつく。
  expect(await body.locator('pre code [class^="hljs-"]').count()).toBeGreaterThan(0);
  await expect(body.locator('.emoji').first()).toBeVisible();

  const spoiler = body.locator('.spoiler');
  const color = () => spoiler.evaluate((element) => getComputedStyle(element).color);
  const hidden = await color();
  await spoiler.click();
  await expect(spoiler).toHaveAttribute('shown', '');
  expect(await color()).not.toBe(hidden);
});

test('自分へのメンションだけを強調する', async ({ page }) => {
  const mentions = (await shown(page, 'rich')).locator('.markdown-body .message-user-link');
  await expect(mentions).toHaveText('@alice');
  const style = await mentions.evaluate((element) => {
    const { backgroundColor } = getComputedStyle(element);
    return backgroundColor;
  });
  expect(style).not.toBe('rgba(0, 0, 0, 0)');
});

test('投稿に書かれたHTMLや表示名のHTMLは、実行も解釈もしない', async ({ page }) => {
  await open(page, '/users/mallory');
  await expect(page.locator('main h1').first()).toHaveText('<script>マロリー</script>');
});

test('画像を拡大し、操作して、閉じられる', async ({ page }) => {
  const post = await shown(page, 'single');
  const image = post.locator('.file-image');
  await image.click();
  const viewer = page.getByRole('dialog', { name: 'portrait.png' });
  await expect(viewer).toBeVisible();
  await expect(viewer.locator('.viewer-footer')).toContainText('#general');
  const target = viewer.locator('.viewer-area img');
  const width = async () => (await target.boundingBox())?.width ?? 0;
  await expect.poll(width).toBeGreaterThan(100);
  const before = await width();
  await target.hover();
  // 本家と同じく、Ctrlを押しながらのホイールで拡大し、押さなければ移動する。
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -100);
  await page.keyboard.up('Control');
  await expect.poll(width).toBeGreaterThan(before);
  await page.keyboard.press('Escape');
  await expect(viewer).toHaveCount(0);
  // 閉じたら、開く前の場所に戻る。
  await expect(image).toBeFocused();

  await image.click();
  await expect(viewer).toBeVisible();
  await page.mouse.click(8, 450);
  await expect(page.locator('.viewer')).toHaveCount(0);
});

test('画面の中で移動したときも、数式は最初から数式用のCSSで表示する', async ({ page, log }) => {
  await page.route('**/katex.min.css', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 300));
    await route.continue();
  });
  await open(page, '/users');
  await page.locator('.sidebar').getByRole('link', { name: '投稿' }).click();
  const font = await page.waitForFunction(() => {
    const math = document.querySelector('.markdown-body .katex');
    return math && getComputedStyle(math).fontFamily;
  });
  expect(await font.jsonValue()).toContain('KaTeX');
  expect(log.problems).toEqual([]);
});

test('画像の領域は、読み込む前から決まっている', async ({ page }) => {
  await page.route('**/api/files/**', () => new Promise(() => {}));
  await page.goto('/messages?bots=1', { waitUntil: 'commit' });
  const post = await shown(page, 'single');
  const size = async () => {
    const box = await post.locator('.file-image img').boundingBox();
    return [Math.round(box?.width ?? 0), Math.round(box?.height ?? 0)];
  };
  const before = await size();
  expect(Math.min(...before)).toBeGreaterThan(150);
  await page.unroute('**/api/files/**');
  await page.reload();
  await shown(page, 'single');
  await expect
    .poll(() => post.locator('.file-image img').evaluate((image: HTMLImageElement) => image.naturalWidth))
    .toBeGreaterThan(0);
  expect(await size()).toEqual(before);
});

test('大きなSVGは、見える直前まで読み込まない', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 300 });
  await open(page, '/messages');
  const { posts } = await traq.world();
  const image = page
    .locator('.post', { has: page.locator(`.post-link[href$="${posts.vector}"]`) })
    .locator('.file-image img');
  // 画面の下の端から600px先に置く。ブラウザーの先読みなら読み込む近さ。
  await image.evaluate((element) => scrollBy(0, element.getBoundingClientRect().top - innerHeight - 600));
  const distance = await image.evaluate((element) => element.getBoundingClientRect().top - innerHeight);
  expect(distance).toBeCloseTo(600, -1);
  await page.waitForTimeout(500);
  await expect(image).not.toHaveAttribute('src');
  const box = await image.boundingBox();
  await image.scrollIntoViewIfNeeded();
  await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBeGreaterThan(0);
  const after = await image.boundingBox();
  expect([after?.width, after?.height]).toEqual([box?.width, box?.height]);
});

test('動画・音声・ファイルを種類ごとに、カードに収まる分だけ表示する', async ({ page, log }) => {
  const media = await shown(page, 'media');
  const video = media.locator('video');
  await expect(video).toHaveAttribute('preload', 'none');
  await expect(video).toHaveCSS('object-fit', 'contain');
  await expect(media.locator('.files-rest')).toHaveText('+2');

  const sounds = await shown(page, 'sounds');
  await expect(sounds.locator('.files-rest')).toHaveText('+2');
  const audio = sounds.locator('.audio');
  await expect(audio.locator('.audio-time')).toHaveText('0:00 / 0:01');
  await audio.getByRole('button', { name: '再生する' }).click();
  await expect
    .poll(() => audio.locator('audio').evaluate((element: HTMLAudioElement) => element.played.length))
    .toBe(1);

  const documents = await shown(page, 'documents');
  await expect(documents.locator('.file-card')).toHaveCount(4);
  await expect(documents.locator('.files-rest')).toHaveCount(0);
  const file = documents.locator('.file-card').first();
  await expect(file).toContainText('資料.pdf');
  await expect(file.getByRole('link', { name: '資料.pdfをダウンロード' })).toHaveAttribute('download', '資料.pdf');
  expect(log.problems).toEqual([]);
});

test('リンクのカードを出し、外部のサイトには押すまで接続しない', async ({ page, log }) => {
  const external: string[] = [];
  await page.route(/^https:/, (route) => {
    external.push(new URL(route.request().url()).hostname);
    return route.fulfill({ body: '<p>post</p>', contentType: 'text/html' });
  });
  const card = (await shown(page, 'link')).locator('.link-website');
  await expect(card).toContainText('example.comの記事');
  await expect(card).toHaveAttribute('rel', 'noopener noreferrer');
  const post = await shown(page, 'tweet');
  await page.waitForLoadState('networkidle');
  expect(log.requests.filter((url) => url.startsWith('https:'))).toEqual([]);
  await post.getByRole('button', { name: 'ポストを表示' }).click();
  const embed = post.locator('iframe[title="Xのポスト"]');
  await expect(embed).toBeVisible();
  expect(external).toEqual(['platform.twitter.com']);
  // 長いポストでも、投稿の枠の中に収める。
  await embed.evaluate((element: HTMLIFrameElement) => (element.style.height = '900px'));
  const bottom = async (target: typeof embed) => {
    const box = await target.boundingBox();
    return (box?.y ?? 0) + (box?.height ?? 0);
  };
  expect(await bottom(embed)).toBeLessThan(await bottom(post));
});

test('入りきらない投稿だけ、続きがあることを示す', async ({ page }) => {
  await expect((await shown(page, 'long')).locator('.clip')).toHaveAttribute('data-clipped', 'true');
  await expect((await shown(page, 'link')).locator('.clip[data-clipped]')).toHaveCount(0);
});

test('スタンプを押すと、そのスタンプの多い順に並べ替え、もう一度押すと戻る', async ({ page }) => {
  const choice = page.locator('.stamp-choices').getByTitle(':iine:');
  await choice.click();
  await expect(page).toHaveURL(/stamp=iine/);
  await expect(choice).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.post-count').first()).toHaveAttribute('title', ':iine:');
  await choice.click();
  await expect(page).not.toHaveURL(/stamp=/);
  await expect(choice).toHaveAttribute('aria-pressed', 'false');
});

test('カードの上でスタンプを渡り歩いても、強調がちらつかない', async ({ page }) => {
  await open(page, '/messages');
  const row = page.locator('.message-stamps', { has: page.locator('a:nth-child(2)') }).first();
  await row.scrollIntoViewIfNeeded();
  const post = page.locator('.post', { has: row }).first();
  const boxes = await row.locator('a').evaluateAll((items) =>
    items.map((item) => {
      const { left, right, top, height } = item.getBoundingClientRect();
      return { left, right, y: top + height / 2 };
    }),
  );
  const [first, second] = boxes;
  if (!first || !second) throw new Error('スタンプが見つかりません');
  expect(second.left - first.right).toBeGreaterThan(1);
  const plain = await post.evaluate((element) => getComputedStyle(element).borderColor);
  const seen: string[] = [];
  for (let x = first.left + 1; x < second.right; x += 0.5) {
    await page.mouse.move(x, first.y);
    seen.push(
      await post.evaluate((element) =>
        JSON.stringify([
          getComputedStyle(element).borderColor,
          element.querySelectorAll('.message-stamps a:hover').length,
        ]),
      ),
    );
  }
  // どこにいても、カードの強調は同じで、どれか1つのスタンプを指している。
  expect(new Set(seen).size).toBe(1);
  const [color, pointed] = JSON.parse(seen[0] ?? '[]');
  expect(color).not.toBe(plain);
  expect(pointed).toBe(1);
});

test('カードのどこを押しても投稿を開き、中のメンションや引用は別の画面へ移らない', async ({ page }) => {
  await open(page, '/messages');
  const cards = page.locator('.post');
  const inner = await cards.evaluateAll((items) =>
    items.flatMap((item) => [
      ...[...item.querySelectorAll('.quote a:not(.markdown-body a)')].map((link) => link.outerHTML.slice(0, 80)),
      ...[...item.querySelectorAll('.markdown-body a')].flatMap((link) =>
        /\/(user|group|channel)\//.test(link.getAttribute('href') ?? '') ? link.outerHTML.slice(0, 80) : [],
      ),
    ]),
  );
  expect(inner).toEqual([]);
  // メンション、引用、余白のどこでも、いちばん上にあるのは投稿へのリンク。
  const top = await cards.evaluateAll((items) =>
    items.flatMap((item) =>
      [...item.querySelectorAll('.message-user-link, .quote-header, .quote-footer, .post-count')].flatMap((part) => {
        part.scrollIntoView({ block: 'center' });
        const { left, top: y, width, height } = part.getBoundingClientRect();
        const clip = part.closest('.post-body')?.getBoundingClientRect();
        if (clip && y + height > clip.bottom) return [];
        return document.elementFromPoint(left + width / 2, y + height / 2)?.className ?? '';
      }),
    ),
  );
  expect(top.length).toBeGreaterThan(5);
  expect(new Set(top)).toEqual(new Set(['post-link']));
  // 長くて下をぼかした本文も同じ。ぼかすと重なり順が変わる。
  const clipped = page.locator('.clip[data-clipped]').first();
  await clipped.scrollIntoViewIfNeeded();
  expect(
    await clipped.evaluate((element) => {
      const { left, top: y, height } = element.getBoundingClientRect();
      return document.elementFromPoint(left + 4, y + height / 2)?.className;
    }),
  ).toBe('post-link');
  // 横にスクロールする表は指で動かせるようにしつつ、押せば開く。
  const opened = page.context().waitForEvent('page');
  await page.locator('.post td').first().click();
  expect((await opened).url()).toContain('/messages/');
});
