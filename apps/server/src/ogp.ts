import type { Ogp } from 'traq-bot-ts';
import { TTLCache } from '@/cache';
import { api } from '@/traQ/api';

export type OpenGraph = {
  type: string;
  title: string;
  description?: string;
  image?: string;
  video?: string;
};

const successTtl = 24 * 60 * 60;
const failureTtl = 10 * 60;

const youtubeHosts = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com']);

const isYouTubeVideo = (url: URL) => {
  if (url.hostname === 'youtu.be') return url.pathname.length > 1;
  if (!youtubeHosts.has(url.hostname)) return false;
  return (url.pathname === '/watch' && url.searchParams.has('v')) || /^\/(shorts|live)\/./.test(url.pathname);
};

// 本家と同じく、httpsの画像と動画だけを使う。
const httpsUrl = (url?: string | null) => (url?.startsWith('https://') ? url : undefined);
const mediaUrl = (media?: { url: string; secureUrl: string | null }) => httpsUrl(media?.secureUrl ?? media?.url);

const fromTraq = (ogp: Ogp): OpenGraph | null =>
  ogp.title
    ? {
        type: ogp.type,
        title: ogp.title,
        description: ogp.description || undefined,
        image: mediaUrl(ogp.images[0]),
        video: mediaUrl(ogp.videos[0]),
      }
    : null;

// traQが動画ページの代わりに同意画面などを取得すると、画像や動画のURLが欠ける。
const isComplete = (og: OpenGraph | null) => !!og?.image && !!og.video;

let youtubeBlockedUntil = 0;

const fetchYouTube = async (url: URL): Promise<OpenGraph | null> => {
  if (Date.now() < youtubeBlockedUntil) return null;
  const params = new URLSearchParams({ format: 'json', url: url.href });
  const res = await fetch(`https://www.youtube.com/oembed?${params}`, {
    headers: { 'User-Agent': 'traQing (+https://github.com/cp-20/traQing)' },
    signal: AbortSignal.timeout(5000),
  });
  if (res.status === 429) {
    const seconds = Number(res.headers.get('Retry-After')) || failureTtl;
    youtubeBlockedUntil = Date.now() + seconds * 1000;
  }
  if (!res.ok) return null;
  const data = (await res.json()) as { title?: string; author_name?: string; thumbnail_url?: string; html?: string };
  if (!data.title) return null;
  return {
    type: 'video.other',
    title: data.title,
    description: data.author_name,
    image: httpsUrl(data.thumbnail_url),
    video: data.html?.match(/ src="(https:\/\/www\.youtube\.com\/embed\/[^"]+)"/)?.[1].replaceAll('&amp;', '&'),
  };
};

const ignoreError = async <T>(name: string, request: Promise<T>) => {
  try {
    return await request;
  } catch (error) {
    console.warn(`Failed to fetch Open Graph from ${name}`, error instanceof Response ? error.status : error);
    return null;
  }
};

const cache = new TTLCache<string, OpenGraph | null>((og) => (og ? successTtl : failureTtl), 5000);

// 外部サイトへは直接アクセスせず、traQが7日間保存しているOGPを使う。
// BotはOGPのAPIを使えないため、閲覧者のトークンで取得する。
export const getOpenGraph = (href: string, token: string) => {
  const url = new URL(href);
  url.hash = '';
  return cache.get(url.href, async (stale) => {
    const fetched = await ignoreError(
      'traQ',
      api.ogp
        .getOgp({ url: href }, { headers: { Authorization: `Bearer ${token}` } })
        .then(({ data }) => fromTraq(data)),
    );
    if (!isYouTubeVideo(url)) return fetched ?? stale ?? null;
    if (isComplete(fetched)) return fetched;
    // 「YouTube」のようなタイトルだけの結果は、内容が分からないので使わない。
    return (await ignoreError('YouTube', fetchYouTube(url))) ?? stale ?? (fetched?.image ? fetched : null);
  });
};
