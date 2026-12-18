import { openLocalServer, benchmarkUserId as userId } from './local';

const year = '2024';
const { request, sql, forgotCaches, close } = await openLocalServer('recap_bench');

// 698349f の表示順を再現。各チャンネルの投稿者はチャンネル一覧が届いた時点で取得する。
const range = { after: `${year}-01-01T00:00:00.000Z`, before: `${year}-12-31T23:59:59.999Z` };
type Scenario = 'before' | 'after' | 'afterWithComparison';
const measure = async (scenario: Scenario) => {
  let requests = 0;
  let bytes = 0;
  const times = new Map<string, number>();
  const get = async (path: string, params: Record<string, string>) => {
    requests++;
    const start = performance.now();
    const response = await request(`/${path}?${new URLSearchParams(params)}`);
    if (!response.ok) throw new Error(`${path}: ${response.status} ${await response.text()}`);
    const body = await response.bytes();
    bytes += body.byteLength;
    const result = JSON.parse(new TextDecoder().decode(body));
    const key = [path, params.groupBy, params.target].filter(Boolean).join('/');
    times.set(key, Math.max(times.get(key) ?? 0, performance.now() - start));
    return result;
  };
  const messages = (params: Record<string, string>) =>
    get('messages', { ...range, order: 'desc', orderBy: 'target', ...params });
  const stamps = (params: Record<string, string>) =>
    get('stamps', { ...range, order: 'desc', orderBy: 'count', ...params });
  const withAuthors = async (channels: Promise<{ channel: string }[]>) =>
    Promise.all((await channels).map(({ channel }) => messages({ channelId: channel, groupBy: 'user', limit: '1' })));

  const highlights = () =>
    get('stamps', { ...range, messageUserId: userId, groupBy: 'message', orderBy: 'count', limit: '10' });

  const start = performance.now();
  if (scenario === 'before') {
    await Promise.all([
      messages({ groupBy: 'user', target: 'count' }),
      messages({ groupBy: 'user', target: 'contentSum' }),
      stamps({ groupBy: 'user' }),
      stamps({ groupBy: 'messageUser' }),
      messages({ userId, groupBy: 'day', target: 'count', orderBy: 'date', order: 'asc' }),
      withAuthors(messages({ userId, groupBy: 'channel', target: 'count', limit: '10' })),
      withAuthors(stamps({ userId, groupBy: 'channel', limit: '10' })),
      stamps({ userId, groupBy: 'stamp' }),
      get('stamps-mean-usage', { ...range, target: 'user' }),
      stamps({ messageUserId: userId, groupBy: 'stamp' }),
      get('stamps-mean-usage', { ...range, target: 'user' }),
      // スタンプ一覧取得後にも range が作り直され、同じ注目投稿を再度取得していた。
      highlights(),
      highlights(),
    ]);
  } else {
    await get('recap', { userId, year });
    if (scenario === 'afterWithComparison') await get('recap/comparison', { userId, year });
  }
  return { elapsed: performance.now() - start, bytes, requests, times };
};

const median = (values: number[]) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)].toFixed(2);

try {
  if (process.argv.includes('--seed')) {
    await sql.unsafe(await Bun.file(`${import.meta.dir}/seed.sql`).text()).simple();
  }
  const [counts] =
    await sql`select (select count(*) from messages) as messages, (select count(*) from message_stamps) as stamps`;
  if (Number(counts.messages) !== 240000 || Number(counts.stamps) !== 480000)
    throw new Error('Check fixture or run --seed');
  const [{ count: initial }] = await sql`select count(*) from api_query_measurements`;
  let totalRequests = Number(initial);
  const cases: Scenario[] = ['before', 'after', 'afterWithComparison'];
  for (const scenario of cases) {
    totalRequests += (await measure(scenario)).requests;
    const cold: Awaited<ReturnType<typeof measure>>[] = [];
    const warm: Awaited<ReturnType<typeof measure>>[] = [];
    for (let i = 0; i < 11; i++) {
      forgotCaches();
      cold.push(await measure(scenario));
      warm.push(await measure(scenario));
    }
    totalRequests += [...cold, ...warm].reduce((n, trial) => n + trial.requests, 0);
    console.log(scenario, {
      requests: cold[0].requests,
      bytes: cold[0].bytes,
      coldMs: median(cold.map((x) => x.elapsed)),
      warmMs: median(warm.map((x) => x.elapsed)),
      breakdownMs: Object.fromEntries(
        [...cold[0].times.keys()].map((k) => [k, median(cold.map((x) => x.times.get(k) ?? 0))]),
      ),
    });
  }
  // APIメトリクスは応答後に書き込まれる。計測外で保存完了を確認してからDBを閉じる。
  for (let i = 0; ; i++) {
    const [{ count }] = await sql`select count(*) from api_query_measurements`;
    if (Number(count) >= totalRequests) break;
    if (i === 100) throw new Error('Missing API query measurements');
    await Bun.sleep(10);
  }
} finally {
  await close();
}
