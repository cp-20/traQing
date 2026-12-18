import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { chromium } from 'playwright-core';
import { benchmarkUserId, openLocalServer } from '../../server/scripts/recap/local';

// ビルド済みの画面と集計APIを接続する。traQ・画像・フォントへの外部通信は発生させない。
export const server = await openLocalServer('recap_bench');
const { sql } = server;
export const browser = await chromium.launch();
export const dist = join(import.meta.dir, '../dist');
const me = { id: benchmarkUserId, name: 'recap', displayName: '振り返り' };
const channels =
  await sql`select md5('channel' || i)::uuid as id, 'channel' || i as name, null as "parentId", array[]::text[] as children
    from generate_series(0, 159) i`;
const stamps: { id: string; name: string }[] =
  await sql`select md5('stamp' || i)::uuid as id, 'stamp' || i as name from generate_series(0, 499) i`;
const metadata: Record<string, unknown> = {
  '/me': me,
  '/users': [
    me,
    ...(await sql`select md5('user' || i)::uuid as id, 'user' || i as name, 'User' || i as "displayName"
    from generate_series(0, 1199) i`),
  ],
  '/channels': channels,
  '/message-stamps': stamps,
  '/groups': [{ id: 'test', name: 'team', members: [{ id: me.id }] }],
  '/admin/query-metrics': Array.from({ length: 4 }, (_, i) => ({
    id: String(i),
    method: 'GET',
    path: '/messages',
    query: `groupBy=user&limit=${10 + i}`,
    count: 100,
    totalDurationMs: 1000,
    averageDurationMs: 10,
    p99DurationMs: 50,
    histogram: [
      { label: '0–10ms', count: 80 },
      { label: '10–50ms', count: 20 },
    ],
  })),
  '/subscriptions':
    await sql`select md5('channel' || i)::uuid as "channelId", 1 as level from generate_series(0, 79) i`,
};

type MessageSample = { content: string; reactions: number; delay: number };

export const open = async (
  width: number,
  dark: boolean,
  directory = dist,
  messages: string | MessageSample[] = '振り返りの**テスト投稿**',
) => {
  const page = await browser.newPage({
    viewport: { width, height: 900 },
    colorScheme: dark ? 'dark' : 'light',
    timezoneId: 'America/Los_Angeles',
  });
  const calls: string[] = [];
  const scripts = new Set<string>();
  const scriptBytes = async () => {
    let bytes = 0;
    for (const path of scripts) bytes += gzipSync(await Bun.file(path).bytes()).byteLength;
    return bytes;
  };
  const errors: string[] = [];
  const requests: string[] = [];
  let messageIndex = 0;
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/*', async (route) => {
    const { hostname, pathname, search } = new URL(route.request().url());
    if (hostname === 'image-proxy.trap.jp') {
      return route.fulfill({
        contentType: 'image/svg+xml',
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48"><rect width="48" height="48" fill="#9bacbb"/></svg>',
      });
    }
    if (hostname !== 'recap.test') return route.abort();
    if (!pathname.startsWith('/api/')) {
      const file = route.request().isNavigationRequest() ? 'index.html' : pathname;
      if (file.endsWith('.js')) scripts.add(join(directory, file));
      return route.fulfill({ path: join(directory, file) });
    }
    const path = pathname.slice(4);
    calls.push(path);
    const params = new URLSearchParams(search);
    params.sort();
    requests.push(`${path}?${params}`);
    if (metadata[path]) return route.fulfill({ json: metadata[path] });
    if (path === '/group-ranking' && params.get('groupBy') === 'group') {
      return route.fulfill({ json: [{ group: 'test', count: 1 }] });
    }
    if (path === '/tag-ranking' && params.get('groupBy') === 'tag') {
      return route.fulfill({ json: Array.from({ length: 50 }, (_, i) => ({ group: `tag${i}`, count: 50 - i })) });
    }
    if (path.startsWith('/messages/')) {
      const sample = typeof messages === 'string' ? undefined : messages[messageIndex++ % messages.length];
      if (sample?.delay) await Bun.sleep(sample.delay);
      const createdAt = '2024-06-01T00:00:00Z';
      return route.fulfill({
        json: {
          id: path.slice(10),
          userId: me.id,
          channelId: channels[0].id,
          content: sample?.content ?? messages,
          createdAt,
          stamps: stamps
            .slice(0, sample?.reactions ?? 0)
            .map(({ id }, index) => ({ stampId: id, count: index + 1, createdAt })),
        },
      });
    }
    const response = await server.request(path + search);
    if (!response.ok) errors.push(path);
    return route.fulfill({ status: response.status, contentType: 'application/json', body: await response.text() });
  });
  const goto = (path: string) => page.goto(`http://recap.test${path}`);
  return { page, goto, calls, errors, requests, scriptBytes };
};
