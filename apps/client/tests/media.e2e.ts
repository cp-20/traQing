import assert from 'node:assert/strict';
import { join } from 'node:path';
import type { Page } from 'playwright-core';
import { browser, open, server } from './browser';

// 必要な環境変数はbrowser.tsが設定する。
const { api } = await import('../../server/src/traQ/api');

// traQの応答だけを差し替え、ファイルとOGPは実際のサーバーのルートを通す。
const fixture = (name: string) => Bun.file(join(import.meta.dir, 'fixtures', name)).bytes();
const [video, gif] = await Promise.all([fixture('video.webm'), fixture('animated.gif')]);
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const thumbnails = [{ type: 'image', mime: 'image/png', width: 480, height: 320 }];
// 4秒の無音のWAV。
const wav = () => {
  const samples = 8000 * 4;
  const buffer = Buffer.alloc(44 + samples, 128);
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + samples, 4);
  buffer.write('WAVEfmt ', 8);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(8000, 24);
  buffer.writeUInt32LE(8000, 28);
  buffer.writeUInt16LE(1, 32);
  buffer.writeUInt16LE(8, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(samples, 40);
  return new Uint8Array(buffer);
};
const bars = Array.from({ length: 64 }, (_, i) => `M${i * 20} 270v-${40 + ((i * 53) % 200)}h12V270z`).join('');
const waveform = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 540"><path d="${bars}"/></svg>`;
const waveforms = [{ type: 'waveform', mime: 'image/svg+xml', width: 1280, height: 540 }];
const { id: uploaderId } = await (await server.sql`select md5('user1')::uuid as id`)[0];
const { id: channelId } = await (await server.sql`select md5('channel1')::uuid as id`)[0];
const files = new Map([
  [id(1), { name: 'movie.webm', mime: 'video/webm', body: video }],
  [id(2), { name: 'animated.gif', mime: 'image/gif', body: gif, isAnimatedImage: true, thumbnails }],
  [id(3), { name: '資料.zip', mime: 'application/zip', body: gif }],
  [id(5), { name: '波形あり.wav', mime: 'audio/wav', body: wav(), thumbnails: waveforms }],
  [id(6), { name: '波形なし.wav', mime: 'audio/wav', body: wav() }],
  [id(7), { name: '再生不可.xyz', mime: 'audio/x-unknown', body: gif }],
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
    if (String(input).endsWith('/thumbnail?type=waveform')) {
      return new Response(waveform, { headers: { 'Content-Type': 'image/svg+xml' } });
    }
    const match = String(input).match(/\/files\/([^/]+)(\/thumbnail\?type=image)?$/);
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
    const base = { size: body.length, isAnimatedImage: false, thumbnails: [], createdAt: '2024-06-01T00:00:00Z' };
    return { data: { ...base, id: fileId, channelId, uploaderId, ...meta } };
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

const show = async (content: string, width = 1280, dark = false, prepare?: (page: Page) => Promise<void>) => {
  const result = await open(width, dark, undefined, content);
  const { page } = result;
  page.setDefaultTimeout(6000);
  await prepare?.(page);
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
  const viewer = single.page.locator('dialog[open]');
  const picture = viewer.locator('.traq-viewer-area img');
  await picture.waitFor();
  assert.equal(await picture.getAttribute('src'), `/api/files/${id(2)}`);
  await picture.evaluate((el: HTMLImageElement) => el.decode());
  const original = await picture.boundingBox();
  assert.ok(original);
  const x = original.x + original.width / 2;
  const y = original.y + original.height / 2;
  await single.page.mouse.move(x, y);
  await single.page.keyboard.down('Control');
  await single.page.mouse.wheel(0, -100);
  await single.page.keyboard.up('Control');
  const width = async () => (await picture.boundingBox())?.width ?? 0;
  await single.page.waitForFunction(
    (before) => (document.querySelector('.traq-viewer-area img')?.getBoundingClientRect().width ?? 0) > before * 2.5,
    original.width,
  );
  assert.equal(await single.page.evaluate(() => window.visualViewport?.scale), 1);
  await single.page.mouse.down();
  await single.page.mouse.move(x + 40, y + 20);
  await single.page.mouse.up();
  const moved = await picture.boundingBox();
  assert.ok(moved && Math.abs(moved.x + moved.width / 2 - x - 40) < 1, 'ドラッグした分だけ動く');
  assert.ok((await width()) > original.width);
  assert.equal(await viewer.count(), 1, '画像の上でのドラッグでは閉じない');
  await viewer.getByText('#channel1', { exact: true }).waitFor();
  await viewer.getByText('User1', { exact: true }).waitFor();
  await viewer.getByRole('link', { name: 'animated.gifをダウンロード' }).waitFor();
  await single.page.waitForTimeout(300);
  if (screenshots) await single.page.screenshot({ path: join(screenshots, 'viewer.png') });
  await single.page.keyboard.press('Escape');
  await viewer.waitFor({ state: 'detached' });
  await image.click();
  await viewer.getByRole('button', { name: '閉じる' }).click();
  await viewer.waitFor({ state: 'detached' });
  await image.click();
  await picture.waitFor();
  await single.page.mouse.click(20, 450);
  await viewer.waitFor({ state: 'detached' });
  assert.deepEqual(single.errors, []);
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

// タッチ端末では2本指で拡大し、操作欄を常に表示する。
const checkTouch = async () => {
  const { page, card, errors } = await show(link(2), 390);
  await card.locator('.traq-file-image').click();
  const picture = page.locator('.traq-viewer-area img');
  await picture.waitFor();
  await picture.evaluate((el: HTMLImageElement) => el.decode());
  const before = await picture.boundingBox();
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', gap?: number) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: gap
        ? [
            { x: 195 - gap, y: 450, id: 0 },
            { x: 195 + gap, y: 450, id: 1 },
          ]
        : [],
    });
  await touch('touchStart', 20);
  await touch('touchMove', 40);
  await touch('touchMove', 60);
  await touch('touchEnd');
  const after = await picture.boundingBox();
  assert.ok(before && after && Math.abs(after.width / before.width - 3) < 0.1, '指の間隔に合わせて拡大する');
  assert.deepEqual(errors, []);
  await page.close();
  console.log('ok 2本指での拡大');
};

const checkAudio = async () => {
  const { page, card, errors } = await show(`${link(5)}\n${link(6)}\n${link(7)}`);
  const players = card.locator('.traq-audio');
  await players.nth(2).waitFor();
  const [first, second, unknown] = [players.nth(0), players.nth(1), players.nth(2)];
  await first.getByText('0:00 / 0:04').waitFor();
  assert.equal(await unknown.getByRole('button', { name: '再生する' }).isDisabled(), true);
  assert.equal(await second.locator('.traq-audio-waveform').count(), 0);

  const paused = () =>
    card.locator('.traq-audio audio').evaluateAll((els) => els.map((el) => (el as HTMLAudioElement).paused));
  await first.getByRole('button', { name: '再生する' }).click();
  await first.getByRole('button', { name: '一時停止する' }).waitFor();
  await second.getByRole('button', { name: '再生する' }).click();
  await second.getByRole('button', { name: '一時停止する' }).waitFor();
  await first.getByRole('button', { name: '再生する' }).waitFor();
  assert.deepEqual(await paused(), [true, false, true], '同時に再生するのは1つだけ');
  await second.getByRole('button', { name: '一時停止する' }).click();

  const box = await first.locator('.traq-audio-waveform').boundingBox();
  assert.ok(box && box.height === 60);
  await page.mouse.click(box.x + box.width * 0.75, box.y + 30);
  await first.getByText('0:03 / 0:04').waitFor();
  const time = await first.locator('audio').evaluate((el: HTMLAudioElement) => el.currentTime);
  assert.ok(Math.abs(time - 3) < 0.15, `波形をクリックした位置に移動する (${time})`);
  if (screenshots) await card.screenshot({ path: join(screenshots, 'audio.png') });

  await first.getByRole('button', { name: 'ミュートする' }).click();
  await first.getByRole('button', { name: 'ミュートを解除する' }).waitFor();
  await first.getByRole('button', { name: 'ループ再生を有効にする' }).click();
  await first.getByRole('button', { name: 'ループ再生を無効にする' }).waitFor();
  const state = await first.locator('audio').evaluate((el: HTMLAudioElement) => [el.volume, el.loop]);
  assert.deepEqual(state, [0, true]);
  assert.deepEqual(errors, []);
  await page.close();

  const mobile = await show(link(5), 360, true);
  await mobile.card.locator('.traq-audio').waitFor();
  assert.equal(await mobile.page.evaluate(() => document.documentElement.scrollWidth), 360);
  if (screenshots) await mobile.card.screenshot({ path: join(screenshots, 'audio-mobile.png') });
  await mobile.page.close();
  console.log('ok 音声の再生、波形でのシーク、音量、ループ');
};

// ヘッドレスのブラウザは小窓を出せないため、ブラウザの機能だけを差し替えて状態の連動を確認する。
const checkPictureInPicture = async () => {
  const { page, card, errors } = await show(link(5), 1280, false, async (target) => {
    await target.addInitScript(() => {
      let current: Element | null = null;
      Object.defineProperty(document, 'pictureInPictureEnabled', { get: () => true });
      Object.defineProperty(document, 'pictureInPictureElement', { get: () => current });
      HTMLVideoElement.prototype.requestPictureInPicture = async function () {
        current = this;
        Object.assign(window, { pinP: this });
        return {} as PictureInPictureWindow;
      };
      document.exitPictureInPicture = async () => {
        const video = current;
        current = null;
        video?.dispatchEvent(new Event('leavepictureinpicture'));
      };
    });
  });
  const open = card.getByRole('button', { name: 'ピクチャーインピクチャー表示' });
  await open.click();
  await card.getByRole('button', { name: '一時停止する' }).waitFor();
  assert.equal(await open.isDisabled(), true);
  await page.evaluate(() => (window as unknown as { pinP: HTMLVideoElement }).pinP.pause());
  await card.getByRole('button', { name: '再生する' }).waitFor();
  await card.getByRole('button', { name: '再生する' }).click();
  await page.waitForFunction(() => !(window as unknown as { pinP: HTMLVideoElement }).pinP.paused);
  await page.evaluate(() => document.exitPictureInPicture());
  await card.getByRole('button', { name: '再生する' }).waitFor();
  assert.equal(await open.isEnabled(), true);
  assert.deepEqual(errors, []);
  await page.close();
  console.log('ok 音声のピクチャーインピクチャー');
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
  await checkTouch();
  await checkAudio();
  await checkPictureInPicture();
  await checkStamps();
  await checkPreviews();
} finally {
  await browser.close();
  await server.close();
}
