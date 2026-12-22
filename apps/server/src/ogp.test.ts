import { afterEach, beforeEach, describe, expect, mock, setSystemTime, test } from 'bun:test';

process.env.TRAQ_TOKEN ??= 'bot';
const { api } = await import('@/traQ/api');
const { getOpenGraph } = await import('@/ogp');

const originalFetch = globalThis.fetch;
const originalGetOgp = api.ogp.getOgp;
const empty = { type: 'empty', title: '', url: '', images: [], description: '', videos: [] };
const media = (url: string) => ({ url, secureUrl: null, type: null, width: null, height: null });
const oEmbed = {
  title: '動画',
  author_name: '投稿者',
  thumbnail_url: 'https://i.ytimg.com/vi/a/hqdefault.jpg',
  html: '<iframe width="200" src="https://www.youtube.com/embed/a?list=b&amp;feature=oembed"></iframe>',
};

let time = new Date('2026-01-01T00:00:00Z').getTime();
const advance = (minutes: number) => {
  time += minutes * 60 * 1000;
  setSystemTime(new Date(time));
};
const mockTraq = (...results: unknown[]) => {
  const fn = mock(async (..._: unknown[]) => {
    const result = results.length > 1 ? results.shift() : results[0];
    if (result instanceof Response) throw result;
    return { ok: true, data: result };
  });
  Object.assign(api.ogp, { getOgp: fn });
  return fn;
};
const mockFetch = (respond: () => Response) => {
  const fn = mock(async (_url: string) => respond());
  Object.assign(globalThis, { fetch: fn });
  return fn;
};

beforeEach(() => {
  console.warn = mock();
  // 前のテストで受けた制限と保存した結果を期限切れにする。
  advance(48 * 60);
});
afterEach(() => {
  setSystemTime();
  globalThis.fetch = originalFetch;
  api.ogp.getOgp = originalGetOgp;
});

describe('OGPの取得', () => {
  test('閲覧者のトークンでtraQから取得し、外部サイトには直接アクセスしない', async () => {
    const getOgp = mockTraq({
      ...empty,
      type: 'article',
      title: '記事',
      images: [{ ...media('http://example.com/a.png'), secureUrl: 'https://example.com/a.png' }],
      videos: [media('http://example.com/a.mp4')],
    });
    const fetch = mockFetch(() => new Response(null, { status: 500 }));
    const og = await getOpenGraph('https://example.com/a', 'viewer');
    expect(og).toEqual({
      type: 'article',
      title: '記事',
      description: undefined,
      image: 'https://example.com/a.png',
      video: undefined,
    });
    expect(getOgp.mock.calls[0]).toEqual([
      { url: 'https://example.com/a' },
      { headers: { Authorization: 'Bearer viewer' } },
    ]);
    await getOpenGraph('https://example.com/a#section', 'other');
    expect(getOgp).toHaveBeenCalledTimes(1);
    expect(fetch).not.toHaveBeenCalled();
  });

  test('失敗は10分後に再取得し、一度取れた結果は取り直せなくても残す', async () => {
    const page = { ...empty, type: 'website', title: 'ページ' };
    const getOgp = mockTraq(empty, page, new Response(null, { status: 500 }));
    const url = 'https://example.com/retry';
    expect(await getOpenGraph(url, 'viewer')).toBeNull();
    advance(9);
    expect(await getOpenGraph(url, 'viewer')).toBeNull();
    expect(getOgp).toHaveBeenCalledTimes(1);
    advance(2);
    expect((await getOpenGraph(url, 'viewer'))?.title).toBe('ページ');
    advance(25 * 60);
    expect((await getOpenGraph(url, 'viewer'))?.title).toBe('ページ');
    expect(getOgp).toHaveBeenCalledTimes(3);
  });
});

describe('XのoEmbed', () => {
  const post = {
    author_name: 'jack',
    author_url: 'https://x.com/jack',
    html: '<blockquote><p lang="en">a &lt;b&gt; &amp;amp; &#39;c&#39;<br>次 <a href="https://t.co/a">pic.twitter.com/a</a></p>&mdash; jack</blockquote>',
  };

  test('traQが取得できないポストの投稿者と本文を補う', async () => {
    mockTraq(empty);
    const fetch = mockFetch(() => Response.json(post));
    expect(await getOpenGraph('https://twitter.com/jack/status/20?s=20', 'viewer')).toEqual({
      type: 'article',
      title: 'jack (@jack)',
      description: "a <b> &amp; 'c'\n次 pic.twitter.com/a",
    });
    expect(new URL(fetch.mock.calls[0][0]).searchParams.get('url')).toBe('https://x.com/jack/status/20');
  });

  test('traQの結果があるときと、ポスト以外では使わない', async () => {
    mockTraq({ ...empty, title: 'traQの結果' }, empty);
    const fetch = mockFetch(() => Response.json(post));
    expect((await getOpenGraph('https://x.com/jack/status/21', 'viewer'))?.title).toBe('traQの結果');
    expect(await getOpenGraph('https://x.com/jack', 'viewer')).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  test('Xの制限はYouTubeの取得を止めない', async () => {
    mockTraq(empty);
    mockFetch(() => new Response(null, { status: 429 }));
    expect(await getOpenGraph('https://x.com/jack/status/22', 'viewer')).toBeNull();
    const fetch = mockFetch(() => Response.json(oEmbed));
    expect(await getOpenGraph('https://x.com/jack/status/23', 'viewer')).toBeNull();
    expect((await getOpenGraph('https://youtu.be/separate', 'viewer'))?.title).toBe('動画');
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

describe('YouTubeのoEmbed', () => {
  test('traQの結果が完全ならoEmbedを使わない', async () => {
    mockTraq({
      ...empty,
      type: 'video.other',
      title: '完全',
      images: [media('https://i.ytimg.com/a.jpg')],
      videos: [media('https://www.youtube.com/embed/a')],
    });
    const fetch = mockFetch(() => Response.json(oEmbed));
    expect((await getOpenGraph('https://www.youtube.com/watch?v=full', 'viewer'))?.title).toBe('完全');
    expect(fetch).not.toHaveBeenCalled();
  });

  test.each([
    'https://youtu.be/a?t=3',
    'https://www.youtube.com/watch?v=a',
    'https://m.youtube.com/shorts/a',
  ])('%s のタイトルだけの結果を補う', async (url) => {
    mockTraq({ ...empty, type: 'website', title: 'YouTube' });
    const fetch = mockFetch(() => Response.json(oEmbed));
    expect(await getOpenGraph(url, 'viewer')).toEqual({
      type: 'video.other',
      title: '動画',
      description: '投稿者',
      image: 'https://i.ytimg.com/vi/a/hqdefault.jpg',
      video: 'https://www.youtube.com/embed/a?list=b&feature=oembed',
    });
    expect(new URL(fetch.mock.calls[0][0]).searchParams.get('url')).toBe(url);
  });

  test('制限されたら指定の時間が過ぎるまで他の動画も問い合わせない', async () => {
    mockTraq(empty);
    const fetch = mockFetch(() => new Response(null, { status: 429, headers: { 'Retry-After': '3600' } }));
    expect(await getOpenGraph('https://youtu.be/limited1', 'viewer')).toBeNull();
    advance(30);
    expect(await getOpenGraph('https://youtu.be/limited2', 'viewer')).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(1);
    advance(31);
    await getOpenGraph('https://youtu.be/limited2', 'viewer');
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  test('チャンネルのページはtraQの結果をそのまま使う', async () => {
    mockTraq({ ...empty, type: 'profile', title: 'チャンネル' });
    const fetch = mockFetch(() => Response.json(oEmbed));
    expect((await getOpenGraph('https://www.youtube.com/@channel', 'viewer'))?.title).toBe('チャンネル');
    expect(fetch).not.toHaveBeenCalled();
  });
});
