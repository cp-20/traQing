// e2eテストと手元での確認に使う、偽のtraQ。直接実行するとTRAQ_PORTで待ち受ける。
import { SQL } from 'bun';
import { startFakeTraq } from './fake-traq';
import { createWorld } from './world';

// 遅い回線のように、HTMLを少しずつ流す中継。途中まで届いた段階の描画を、どの環境でも確実に起こす。
export const startDrip = (port: number, target: string) => {
  Bun.serve({
    port,
    hostname: '127.0.0.1',
    idleTimeout: 60,
    fetch: async (request) => {
      const url = new URL(request.url);
      const headers = new Headers(request.headers);
      headers.set('Accept-Encoding', 'identity');
      const response = await fetch(`${target}${url.pathname}${url.search}`, { headers });
      if (!response.headers.get('Content-Type')?.startsWith('text/html')) return response;
      const html = await response.bytes();
      // 1つの部品の途中でも必ず切れるように細かくする。粗いと、切れ目の位置しだいで、ずれる部品を見逃す。
      const size = 400;
      const body = new ReadableStream<Uint8Array>({
        start: async (controller) => {
          for (let at = 0; at < html.length; at += size) {
            controller.enqueue(html.subarray(at, at + size));
            // CSSとその先頭の数KBが終わったら、描画の間隔より長く待つ。
            if (at > 40_000) await Bun.sleep(20);
          }
          controller.close();
        },
      });
      return new Response(body, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
    },
  });
};

export const startControl = (port: number, databaseUrl?: string) => {
  const fake = startFakeTraq(createWorld({ now: Date.now(), origin: `http://127.0.0.1:${port}` }), port);
  // 本物のtraQにはない、テストから振る舞いを変えるための入口。
  Bun.serve({
    port: port + 1,
    hostname: '127.0.0.1',
    routes: {
      '/requests': {
        GET: () => Response.json(fake.requests),
        DELETE: () => {
          fake.requests.length = 0;
          return new Response();
        },
      },
      '/behavior': {
        PUT: async (request) => {
          const body = (await request.json()) as { delays?: Record<string, number>; failures?: Record<string, number> };
          fake.delays.clear();
          fake.failures.clear();
          for (const [path, wait] of Object.entries(body.delays ?? {})) fake.delays.set(path, wait);
          for (const [path, status] of Object.entries(body.failures ?? {})) fake.failures.set(path, status);
          return new Response();
        },
      },
      // 集計の表を指定した時間だけ止めて、時間のかかる問い合わせを再現する。止まってから応答する。
      '/slow-database': {
        PUT: async (request) => {
          const { seconds } = (await request.json()) as { seconds: number };
          if (!databaseUrl) return new Response(null, { status: 501 });
          const sql = new SQL(databaseUrl, { max: 1 });
          const locked = Promise.withResolvers<void>();
          sql
            .begin(async (tx) => {
              await tx`LOCK TABLE stats_monthly, stats_hourly, stats_top_posts, message_stamps, messages, tags IN ACCESS EXCLUSIVE MODE`;
              locked.resolve();
              await Bun.sleep(seconds * 1000);
            })
            .catch(locked.reject)
            .finally(() => sql.close());
          await locked.promise;
          return new Response();
        },
      },
      '/world': { GET: () => Response.json({ posts: fake.world.posts, users: fake.world.users }) },
      '/subscriptions': { GET: () => Response.json(Object.fromEntries(fake.subscriptions)) },
    },
  });
  console.log(`偽のtraQを ${fake.origin} で動かしています`);
};

if (import.meta.main) startControl(Number(process.env.TRAQ_PORT ?? 8090));
