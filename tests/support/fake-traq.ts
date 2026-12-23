import type { Message, Ogp } from 'traq-bot-ts';
import type { World } from './world';

// 本物のtraQの代わりに、同じ形の応答を返すサーバー。画像プロキシも兼ねる。
export type FakeTraq = {
  origin: string;
  imageOrigin: string;
  world: World;
  // 受け取ったリクエストの「メソッド パス」。
  requests: string[];
  // パスごとの応答の遅れ (ミリ秒) と、失敗させる状態コード。
  delays: Map<string, number>;
  failures: Map<string, number>;
  subscriptions: Map<string, number>;
  stop: () => Promise<void>;
};

export const botToken = 'bot-token';
export const userToken = 'user-token';

const wav = () => {
  const samples = 8000;
  const buffer = Buffer.alloc(44 + samples * 2);
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + samples * 2, 4);
  buffer.write('WAVEfmt ', 8);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(8000, 24);
  buffer.writeUInt32LE(16000, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(samples * 2, 40);
  return buffer;
};

const svg = (width: number, height: number, color: string, text = '') =>
  new Response(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="${color}"/><text x="50%" y="55%" fill="white" font-size="${Math.min(width, height) / 2}" text-anchor="middle" dominant-baseline="middle">${text}</text></svg>`,
    {
      headers: { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'max-age=600', 'Access-Control-Allow-Origin': '*' },
    },
  );

const hue = (text: string) =>
  `hsl(${[...text].reduce((sum, char) => sum + (char.codePointAt(0) ?? 0) * 37, 0) % 360} 45% 45%)`;

const ogp = (url: string): Ogp => ({
  type: 'article',
  title: `${new URL(url).hostname}の記事`,
  url,
  images: [],
  description: '記事の概要が入る。'.repeat(12),
  videos: [],
});

export const startFakeTraq = (world: World, port = 0): FakeTraq => {
  const requests: string[] = [];
  const delays = new Map<string, number>();
  const failures = new Map<string, number>();
  const subscriptions = new Map([
    [world.channels[0]?.id ?? '', 2],
    [world.channels[1]?.id ?? '', 1],
  ]);
  const byId = new Map<string, Message>(world.messages.map((message) => [message.id, message]));
  const me = world.users[0];
  const notFound = () => new Response(null, { status: 404 });
  const detail = (id: string | undefined) => {
    const user = world.users.find((candidate) => candidate.id === id);
    if (!user) return notFound();
    const tags = (world.tags.get(user.id) ?? []).map((tag) => ({ tagId: tag, tag, isLocked: false }));
    return Response.json({ ...user, bio: '', groups: [], tags });
  };

  const routes: [
    string,
    RegExp,
    (match: RegExpMatchArray, url: URL, request: Request) => Response | Promise<Response>,
  ][] = [
    ['GET', /^\/users\/me$/, () => detail(me?.id)],
    [
      'GET',
      /^\/users\/me\/subscriptions$/,
      () => Response.json([...subscriptions].map(([channelId, level]) => ({ channelId, level }))),
    ],
    [
      'PUT',
      /^\/users\/me\/subscriptions\/([\w-]+)$/,
      async ([, id = ''], _, request) => {
        subscriptions.set(id, ((await request.json()) as { level: number }).level);
        return new Response(null, { status: 204 });
      },
    ],
    ['GET', /^\/users$/, () => Response.json(world.users)],
    ['GET', /^\/users\/([\w-]+)$/, ([, id]) => detail(id)],
    ['GET', /^\/groups$/, () => Response.json(world.groups)],
    ['GET', /^\/channels$/, () => Response.json({ public: world.channels })],
    ['GET', /^\/channels\/([\w-]+)\/subscribers$/, ([, id = '']) => Response.json(world.subscribers.get(id) ?? [])],
    ['GET', /^\/stamps$/, () => Response.json(world.stamps)],
    ['GET', /^\/messages\/([\w-]+)$/, ([, id = '']) => (byId.has(id) ? Response.json(byId.get(id)) : notFound())],
    [
      'GET',
      /^\/messages$/,
      (_, url) => {
        const [after = '', before = '9'] = [url.searchParams.get('after') ?? '', url.searchParams.get('before') ?? '9'];
        const hits = world.messages.filter(({ createdAt }) => createdAt > after && createdAt < before);
        return Response.json({ totalHits: hits.length, hits: hits.slice(0, Number(url.searchParams.get('limit'))) });
      },
    ],
    ['GET', /^\/ogp$/, (_, url) => Response.json(ogp(url.searchParams.get('url') ?? ''))],
    [
      'GET',
      /^\/files\/([\w-]+)\/meta$/,
      ([, id = '']) => (world.files.has(id) ? Response.json(world.files.get(id)) : notFound()),
    ],
    [
      'GET',
      /^\/files\/([\w-]+)(\/thumbnail)?$/,
      ([, id = '', small]) => {
        const file = world.files.get(id);
        if (!file) return notFound();
        const [size] = file.thumbnails;
        if (file.mime.startsWith('audio') && !small) {
          return new Response(wav(), { headers: { 'Content-Type': file.mime, 'Content-Disposition': 'inline' } });
        }
        if (file.mime === 'image/svg+xml') return svg(320, 480, '#8c6d4a');
        if (!size) return new Response(file.name, { headers: { 'Content-Type': file.mime } });
        const scale = small ? 1 : 3;
        const image = svg((size.width ?? 0) * scale, (size.height ?? 0) * scale, '#4a6d8c', file.name.slice(0, 1));
        image.headers.set('Content-Disposition', 'inline');
        return image;
      },
    ],
  ];

  const server = Bun.serve({
    port,
    hostname: '127.0.0.1',
    fetch: async (request) => {
      const url = new URL(request.url);
      const image = url.pathname.match(/^\/images\/(icon|stamp)\/(.+)$/);
      if (image) {
        const size = Number(url.searchParams.get('width'));
        const name = decodeURIComponent(image[2] ?? '');
        return svg(size, size, hue(name), image[1] === 'icon' ? name.slice(0, 1).toUpperCase() : '');
      }
      const path = url.pathname.replace(/^\/api\/v3/, '');
      requests.push(`${request.method} ${path}`);
      const wait = [...delays].find(([prefix]) => path.startsWith(prefix))?.[1];
      if (wait) await Bun.sleep(wait);
      const failure = [...failures].find(([prefix]) => path.startsWith(prefix))?.[1];
      if (failure) return new Response(null, { status: failure });

      if (path === '/oauth2/authorize') {
        const back = new URL('/api/auth/callback', url.searchParams.get('client_id') ?? '');
        back.search = String(new URLSearchParams({ code: 'code', state: url.searchParams.get('state') ?? '' }));
        return Response.redirect(back.href, 302);
      }
      if (path === '/oauth2/token') {
        const form = await request.formData();
        if (form.get('code') !== 'code' || !form.get('code_verifier')) return new Response(null, { status: 400 });
        return Response.json({ access_token: userToken, expires_in: 3600 });
      }
      const token = request.headers.get('Authorization')?.replace('Bearer ', '');
      if (token !== botToken && token !== userToken) return new Response(null, { status: 401 });
      for (const [method, pattern, handle] of routes) {
        const match = request.method === method && path.match(pattern);
        if (match) return handle(match, url, request);
      }
      return notFound();
    },
  });
  const origin = `http://127.0.0.1:${server.port}`;
  return {
    origin,
    imageOrigin: `${origin}/images`,
    world,
    requests,
    delays,
    failures,
    subscriptions,
    stop: () => server.stop(true),
  };
};
