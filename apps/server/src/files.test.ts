import { afterEach, expect, mock, test } from 'bun:test';

process.env.TRAQ_TOKEN ??= 'bot';
const { api } = await import('@/traQ/api');
const { getFileMeta, proxyFile, proxyThumbnail } = await import('@/files');

const originalFetch = globalThis.fetch;
const originalGetFileMeta = api.files.getFileMeta;
const mockFetch = (response: Response) => {
  const fn = mock(async (_url: string, _init: RequestInit) => response);
  Object.assign(globalThis, { fetch: fn });
  return fn;
};
afterEach(() => {
  globalThis.fetch = originalFetch;
  api.files.getFileMeta = originalGetFileMeta;
});

const request = (headers: Record<string, string> = {}) => new Request('http://localhost/files/a', { headers });

test('動画の途中だけを要求でき、認証情報や不要なヘッダーは中継しない', async () => {
  const fetch = mockFetch(
    new Response('bc', {
      status: 206,
      headers: {
        'Content-Type': 'video/mp4',
        'Content-Range': 'bytes 1-2/4',
        'Content-Length': '2',
        'Accept-Ranges': 'bytes',
        'Set-Cookie': 'secret=1',
      },
    }),
  );
  const res = await proxyFile('a', request({ Range: 'bytes=1-2', Cookie: 'token=viewer' }));
  const sent = new Headers(fetch.mock.calls[0][1].headers);
  expect(sent.get('range')).toBe('bytes=1-2');
  expect(sent.has('cookie')).toBe(false);
  expect(res.status).toBe(206);
  expect(res.headers.get('content-range')).toBe('bytes 1-2/4');
  expect(res.headers.get('accept-ranges')).toBe('bytes');
  expect(res.headers.has('set-cookie')).toBe(false);
  expect(await res.text()).toBe('bc');
});

test('音声の波形をtraQから取得する', async () => {
  const fetch = mockFetch(new Response('<svg/>', { headers: { 'Content-Type': 'image/svg+xml' } }));
  const res = await proxyThumbnail('a', 'waveform', request());
  expect(fetch.mock.calls[0][0]).toEndWith('/files/a/thumbnail?type=waveform');
  expect(res.headers.get('content-type')).toBe('image/svg+xml');
});

test('投稿されたHTMLを直接開いても実行させない', async () => {
  mockFetch(new Response('<script></script>', { headers: { 'Content-Type': 'text/html' } }));
  const res = await proxyFile('a', request());
  expect(res.headers.get('content-disposition')).toBe('attachment');
  expect(res.headers.get('x-content-type-options')).toBe('nosniff');
});

test('エラーは状態だけを返し、長期間キャッシュさせない', async () => {
  for (const [upstream, expected] of [
    [404, 404],
    [416, 416],
    [500, 502],
  ]) {
    mockFetch(new Response('error', { status: upstream }));
    const res = await proxyFile('a', request());
    expect(res.status).toBe(expected);
    expect(res.headers.has('cache-control')).toBe(false);
    expect(await res.text()).toBe('');
  }
});

test('閲覧できないファイルはnullにし、一時的な失敗は保存しない', async () => {
  const fail = (status: number) => async () => {
    throw new Response(null, { status });
  };
  Object.assign(api.files, { getFileMeta: fail(403) });
  expect(await getFileMeta('private')).toBeNull();
  Object.assign(api.files, { getFileMeta: fail(500) });
  await expect(getFileMeta('temporary')).rejects.toBeInstanceOf(Response);
  const meta = {
    id: 'temporary',
    name: 'a.mp4',
    mime: 'video/mp4',
    size: 4,
    isAnimatedImage: false,
    thumbnails: [],
    createdAt: '2026-01-01T00:00:00Z',
    channelId: null,
    uploaderId: 'user',
  };
  Object.assign(api.files, { getFileMeta: async () => ({ data: { ...meta, md5: 'x' } }) });
  expect(await getFileMeta('temporary')).toEqual(meta);
});
