import assert from 'node:assert/strict';
import { join } from 'node:path';
import { browser, open, server } from './browser';

// 必要な環境変数はbrowser.tsが設定する。
const { api } = await import('../../server/src/traQ/api');

// traQの応答だけを差し替え、ファイルとOGPは実際のサーバーのルートを通す。
const fixture = (name: string) => Bun.file(join(import.meta.dir, 'fixtures', name)).bytes();
const [video, gif] = await Promise.all([fixture('video.webm'), fixture('animated.gif')]);
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const thumbnails = [{ type: 'image', mime: 'image/png', width: 480, height: 320 }];
const files = new Map([
  [id(1), { name: 'movie.webm', mime: 'video/webm', body: video }],
  [id(2), { name: 'animated.gif', mime: 'image/gif', body: gif, isAnimatedImage: true, thumbnails }],
  [id(3), { name: '資料.zip', mime: 'application/zip', body: gif }],
  [id(4), { name: 'photo.gif', mime: 'image/gif', body: gif, thumbnails }],
]);
const ranges: string[] = [];
const originalFetch = globalThis.fetch;
Object.assign(globalThis, {
  fetch: async (input: string, init?: RequestInit) => {
    // oEmbedで取得できるポストと、取得できないポストを1件ずつ返す。
    if (String(input).startsWith('https://publish.x.com/oembed')) {
      if (!String(input).includes('status%2F20')) return new Response(null, { status: 404 });
      return Response.json({
        author_name: 'jack',
        author_url: 'https://x.com/jack',
        html: '<blockquote><p>just setting up my twttr</p></blockquote>',
      });
    }
    const match = String(input).match(/\/files\/([^/]+)(\/thumbnail)?$/);
    if (!match) return originalFetch(input, init);
    const file = files.get(match[1]);
    if (!file) return new Response(null, { status: 404 });
    const headers = { 'Content-Type': match[2] ? 'image/gif' : file.mime, 'Accept-Ranges': 'bytes' };
    const range = new Headers(init?.headers).get('range')?.match(/bytes=(\d+)-(\d*)/);
    if (!range) return new Response(file.body, { headers });
    ranges.push(range[0]);
    const start = Number(range[1]);
    const end = range[2] ? Number(range[2]) : file.body.length - 1;
    return new Response(file.body.slice(start, end + 1), {
      status: 206,
      headers: { ...headers, 'Content-Range': `bytes ${start}-${end}/${file.body.length}` },
    });
  },
});
Object.assign(api.files, {
  getFileMeta: async (fileId: string) => {
    const file = files.get(fileId);
    if (!file) throw new Response(null, { status: 404 });
    const { body, ...meta } = file;
    return { data: { id: fileId, size: body.length, isAnimatedImage: false, thumbnails: [], ...meta } };
  },
});
const media = (url: string) => [{ url, secureUrl: url }];
Object.assign(api.ogp, {
  getOgp: async ({ url }: { url: string }) => {
    const base = { type: 'website', title: '', description: '', images: [], videos: [] };
    if (url.includes('youtube')) {
      const videos = media('https://www.youtube.com/embed/a');
      return {
        data: { ...base, type: 'video.other', title: '動画', images: media('https://i.ytimg.com/a.jpg'), videos },
      };
    }
    if (url.includes('article')) return { data: { ...base, title: '記事', description: '説明' } };
    return { data: { ...base, type: 'empty' } };
  },
});

const show = async (content: string, width = 1280, dark = false) => {
  const result = await open(width, dark, undefined, content);
  const { page } = result;
  page.setDefaultTimeout(6000);
  await page.route('**/api/{files/**,og?*}', async (route) => {
    const { pathname, search } = new URL(route.request().url());
    const response = await server.request(pathname.slice(4) + search, {
      method: 'GET',
      headers: await route.request().allHeaders(),
    });
    await route.fulfill({
      status: response.status,
      headers: Object.fromEntries(response.headers),
      body: Buffer.from(await response.arrayBuffer()),
    });
  });
  await page.route(/^https:\/\/(www\.youtube\.com|i\.ytimg\.com|platform\.twitter\.com)\//, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<script>parent.postMessage({'twttr.embed':{method:'twttr.private.resize',params:[{height:321}]}},'*')</script>`,
    }),
  );
  await page.clock.setFixedTime(new Date('2024-12-01T10:00:00+09:00'));
  await result.goto('/messages');
  const card = page.locator('.traq-message-card:not([aria-hidden])').first();
  await card.waitFor();
  return { ...result, card };
};
const link = (n: number) => `https://q.trap.jp/files/${id(n)}`;
const screenshots = process.env.MEDIA_SCREENSHOTS;

const checkVideo = async () => {
  const { page, card, errors } = await show(`動画\n${link(1)}`);
  const player = card.locator('video');
  await player.waitFor();
  await page.waitForLoadState('networkidle');
  assert.equal(ranges.length, 0, '再生するまで動画を取得しない');
  assert.equal(await card.locator('.traq-file-image').count(), 0);
  const seeked = await player.evaluate(async (el: HTMLVideoElement) => {
    el.muted = true;
    await el.play();
    const done = new Promise((resolve) => el.addEventListener('seeked', resolve, { once: true }));
    el.currentTime = 4;
    await done;
    return { time: el.currentTime, seekable: el.seekable.end(0), width: el.videoWidth };
  });
  assert.ok(seeked.time >= 4 && seeked.seekable > 5, JSON.stringify(seeked));
  assert.equal(seeked.width, 320);
  assert.ok(ranges.length > 0);
  await card.hover();
  await player.hover();
  await card.getByRole('link', { name: 'movie.webmをダウンロード' }).waitFor();
  if (screenshots) await card.screenshot({ path: join(screenshots, 'video.png') });
  assert.deepEqual(errors, []);
  await page.close();
  console.log('ok 動画の再生とシーク');
};

const checkImages = async () => {
  const single = await show(`${link(2)}`);
  const image = single.card.locator('.traq-file-image-large');
  await image.locator('.traq-file-play').waitFor();
  assert.ok((await image.locator('img').getAttribute('src'))?.endsWith('/thumbnail'));
  await image.click();
  const viewer = single.page.locator('dialog[open] img');
  await viewer.waitFor();
  assert.equal(await viewer.getAttribute('src'), `/api/files/${id(2)}`);
  await single.page.keyboard.press('Escape');
  await viewer.waitFor({ state: 'detached' });
  await single.page.close();

  const missing = id(99);
  const { page, card, errors } = await show(
    `${link(2)}\n${link(4)}\n${link(3)}\nhttps://q.trap.jp/files/${missing}`,
    390,
    true,
  );
  const images = card.locator('.traq-file-image');
  await images.first().waitFor();
  assert.equal(await images.count(), 2);
  assert.equal(await card.locator('.traq-file-play').count(), 1);
  const box = await images.first().boundingBox();
  assert.deepEqual([box?.width, box?.height], [240, 160]);
  await card.locator('.traq-file-card').getByText('資料.zip').waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  if (screenshots) await card.screenshot({ path: join(screenshots, 'images.png') });
  assert.deepEqual(errors, []);
  await page.close();
  console.log('ok 画像の大きさ、アニメーション画像の再生、その他のファイル');
};

const checkStamps = async () => {
  const { page, card, errors } = await show(
    ':stamp1: :stamp1.large: :stamp1.ex-large.rotate: :stamp1.conga: :stamp1.party.pyon:',
  );
  const styles = await card.locator('.emoji').evaluateAll((elements) =>
    elements.map((el) => {
      const effects: string[] = [];
      for (let e: Element | null = el; e && !e.matches('.traq-markdown'); e = e.parentElement) {
        const { animationName } = getComputedStyle(e);
        if (animationName !== 'none') effects.push(animationName);
      }
      return [(el as HTMLElement).offsetWidth, ...effects];
    }),
  );
  assert.deepEqual(styles, [[24], [32], [48, 'rotate'], [24, 'conga'], [24, 'pyon', 'party']]);
  if (screenshots) await card.screenshot({ path: join(screenshots, 'stamps.png') });
  assert.deepEqual(errors, []);
  await page.close();
  console.log('ok スタンプの大きさとエフェクト');
};

const checkPreviews = async () => {
  const { page, card, errors } = await show(
    'https://www.youtube.com/watch?v=a https://example.com/article https://example.com/none https://x.com/jack/status/20 https://x.com/alice/status/99',
  );
  await card.getByText('just setting up my twttr').waitFor();
  await card.getByText('jack (@jack)').waitFor();
  await card.getByText('@alice さんのポスト').waitFor();
  await page.waitForLoadState('networkidle');
  assert.equal(await card.locator('.traq-url-preview').count(), 4, '取得できないリンクは本文だけにする');
  assert.equal(await card.locator('iframe').count(), 0);
  if (screenshots) await card.screenshot({ path: join(screenshots, 'previews.png') });
  await card.getByRole('button', { name: '動画を再生' }).click();
  await card.locator('iframe[src="https://www.youtube.com/embed/a"]').waitFor();
  await card.getByRole('button', { name: 'ポストを表示' }).first().click();
  await card.locator('iframe.traq-url-x[style*="321px"]').waitFor();
  assert.deepEqual(errors, []);
  await page.close();
  console.log('ok リンクのプレビュー');
};

try {
  await checkVideo();
  await checkImages();
  await checkStamps();
  await checkPreviews();
} finally {
  await browser.close();
  await server.close();
}
