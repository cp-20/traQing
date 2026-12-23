import { expect, test } from 'bun:test';
import type { MapNode } from '@/shared/types';
import { bucketStarts } from '@/shared/period';
import { DAY, HOUR } from '@/shared/time';
import { createWorld, idOf } from '../support/world';
import { now, prepare } from './setup';

const world = createWorld({ now, size: 600, days: 60 });
const { env, sql } = await prepare('views', world);
const { syncMessages } = await import('@/server/sync/messages');
const { syncRelations } = await import('@/server/sync/relations');
const { monthOf, publishState, rebuildMonths } = await import('@/server/db/rollup');
const { refreshState } = await import('@/server/state');
const { NotFound, views } = await import('@/server/views');

const context = { token: 'bot-token', me: { id: idOf('user', 0), name: 'alice', displayName: 'アリス', bot: false } };

test('画面の見出しに使う内容は、重い集計を待たずに返す', async () => {
  await rebuildMonths(await syncMessages({ before: now + 1 }));
  await syncRelations(() => undefined, 0);
  await publishState(now);
  await refreshState();

  // 集計に使う表を止め、集計が終わらない状態にする。
  const blocker = new Bun.SQL(env.DATABASE_URL, { max: 1 });
  const locked = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const blocking = blocker.begin(async (tx) => {
    await tx`LOCK TABLE stats_monthly, stats_hourly, stats_top_posts, message_stamps, messages IN ACCESS EXCLUSIVE MODE`;
    locked.resolve();
    await release.promise;
  });
  await locked.promise;
  try {
    const lifetime = views.lifetime({ user: 'alice' }, context);
    const headers = Promise.all([
      views.user({ name: 'alice' }, context),
      views.channel({ name: 'gps/times/alice' }, context),
      views.stamp({ name: 'iine' }, context),
      views.group({ name: 'SysAd' }, context),
    ]);
    const [user, channel, stamp, group] = (await Promise.race([headers, Bun.sleep(3000)])) ?? [];
    expect(user?.groups.map(({ name }) => name).slice(0, 2)).toEqual(['hackathon_チーム40', 'hackathon_チーム39']);
    expect(user?.tags.toSorted()).toEqual((world.tags.get(idOf('user', 0)) ?? []).toSorted());
    expect([channel?.channel.path, stamp?.creator?.name, group?.members.length]).toEqual([
      'gps/times/alice',
      expect.any(String),
      4,
    ]);
    expect(await Promise.race([lifetime, Bun.sleep(50)])).toBeUndefined();

    release.resolve();
    const posts = world.messages.filter(({ userId }) => userId === idOf('user', 0)).length;
    expect(await lifetime).toMatchObject({ posts: { count: posts } });
  } finally {
    release.resolve();
    await blocking;
    await blocker.close();
  }
});

test('累計は、投稿・チャンネル・スタンプごとに求める', async () => {
  const channelId = idOf('channel', 4);
  const inChannel = world.messages.filter((message) => message.channelId === channelId);
  const human = inChannel.filter(({ userId }) => ![idOf('user', 12), idOf('user', 13)].includes(userId));
  const channel = await views.lifetime({ channel: 'gps/times/alice' }, context);
  expect(channel.posts?.count).toBe(human.length);
  expect(channel.subscribers?.count).toBe(world.subscribers.get(channelId)?.length);
  expect(Object.keys(await views.lifetime({ stamp: 'iine' }, context))).toEqual(['stamps']);
  await expect(views.lifetime({ user: 'nobody' }, context)).rejects.toThrow(NotFound);
});

const month = { period: '30d', bots: true } as const;
const dayAgo = (days: number) => new Date(now + 9 * HOUR - days * 24 * HOUR).toISOString().slice(0, 10);

test('伸びた順は、前の期間から増えた件数の多い順に並べる', async () => {
  const all = await views.ranking({ ...month, kind: 'poster', limit: 50, offset: 0 }, context);
  const rise = await views.ranking({ ...month, kind: 'poster', limit: 50, offset: 0, sort: 'rise' }, context);
  const gain = ({ count, previous }: { count: number; previous: number | null }) => count - (previous ?? 0);
  // 増えていない人は出さない。
  const gains = all.rows.map(gain).filter((value) => value > 0);
  expect(rise.rows.map(gain)).toEqual(gains.toSorted((a, b) => b - a));
  expect(rise.rows.map(({ rank }) => rank)).toEqual(rise.rows.map((_, index) => index + 1));
  expect(rise.max).toBe(gain(rise.rows[0] ?? { count: 0, previous: 0 }));
});

test('新しい順のスタンプは、使われていないものも含めて、作られた順に並べる', async () => {
  const load = (period: string) =>
    views.ranking({ period, bots: false, kind: 'stamp', limit: 100, offset: 0, sort: 'new' }, context);
  const created = world.stamps.toSorted((a, b) => b.createdAt.localeCompare(a.createdAt));
  const [all, recent] = await Promise.all([load('all'), load('30d')]);
  expect(all.rows.map(({ target }) => target.id)).toEqual(created.map(({ id }) => id));
  // 期間を選ぶと、その間に作られたものだけにする。
  const born = created.filter(({ createdAt }) => Date.parse(createdAt) > now - 29 * DAY);
  expect(born.length).toBeGreaterThan(3);
  expect(recent.rows.map(({ target }) => target.id)).toEqual(born.map(({ id }) => id));
});

test('新しいスタンプの図は、期間の間に作られたものを、作った人ごとに持たせる', async () => {
  const [view, used] = await Promise.all([
    views.births({ period: '30d', bots: false }, context),
    views.ranking({ period: '30d', bots: false, kind: 'stamp', limit: 100, offset: 0 }, context),
  ]);
  const born = world.stamps.filter(({ createdAt }) => Date.parse(createdAt) > now - 29 * DAY);
  expect(view.count).toBe(born.length);
  expect(view.stamps.map(({ stamp }) => stamp.id).toSorted()).toEqual(born.map(({ id }) => id).toSorted());
  for (const { stamp, count, holder } of view.stamps) {
    expect(view.holders[holder]?.user.id).toBe(world.stamps.find(({ id }) => id === stamp.id)?.creatorId ?? '');
    expect(count).toBe(used.rows.find(({ target }) => target.id === stamp.id)?.count ?? 0);
  }
  // 同じ人が同じ日に作ったものは、まとめて持つ。
  expect(view.holders.length).toBeLessThan(view.stamps.length);
  expect(view.holders.map(({ since }) => since)).toEqual(
    view.holders.map(({ since }) => since).toSorted((a, b) => a - b),
  );
  const none = await views.births({ period: '2026-01-01', bots: false }, context);
  expect([none.count, none.holders, none.stamps]).toEqual([0, [], []]);
});

test('チャンネルの地図は、どの階層でも、件数と増減が中身の合計と合う', async () => {
  // 終わった20日間と、その前の20日間。途中の期間だと、前の期間も途中までで比べる。
  const days = (from: number, to: number) => `${dayAgo(from)}..${dayAgo(to)}`;
  const options = { period: days(25, 6), bots: true, kind: 'channel' } as const;
  const map = await views.map(options, context);
  const [{ size, rows }, before] = await Promise.all([
    views.ranking({ ...options, limit: 100, offset: 0 }, context),
    views.ranking({ ...options, period: days(45, 26), limit: 100, offset: 0 }, context),
  ]);
  const inside = (base: string, list: typeof rows) =>
    list.reduce((total, { target, count }) => {
      const path = target.type === 'channel' ? (target.ref?.path ?? '') : '';
      return `${path}/`.startsWith(base && `${base}/`) ? total + count : total;
    }, 0);
  const leaves: string[] = [];
  const check = (nodes: MapNode[], parent: string) => {
    expect(nodes.map(({ count }) => count)).toEqual(nodes.map(({ count }) => count).toSorted((a, b) => b - a));
    for (const node of nodes) {
      expect(`${node.path}/`).toStartWith(parent && `${parent}/`);
      if (!node.nodes) {
        leaves.push(node.path);
        continue;
      }
      expect(node.nodes.length).toBeGreaterThan(1);
      // 前の期間にだけ投稿のあったチャンネルも、階層の増減に数える。
      expect([node.path, node.count, node.previous]).toEqual([
        node.path,
        inside(node.path, rows),
        inside(node.path, before.rows),
      ]);
      check(node.nodes, node.path);
    }
  };
  check(map.nodes, '');
  expect([map.path, map.count, map.previous]).toEqual([null, inside('', rows), inside('', before.rows)]);
  expect(new Set(leaves).size).toBe(size);
  // 通知している人の数には、比べる相手がない。
  const subscribers = await views.map({ ...month, kind: 'subscribers' }, context);
  expect(subscribers.nodes.every(({ previous }) => previous === null)).toBe(true);
});

test('チャンネルの地図と順位を、選んだ階層の中だけに絞れる', async () => {
  const options = { ...month, kind: 'channel' } as const;
  const all = await views.ranking({ ...options, limit: 100, offset: 0 }, context);
  const paths = ({ rows }: typeof all) =>
    rows.map(({ target }) => (target.type === 'channel' ? target.ref?.path : undefined));
  // 名前は大文字と小文字を区別しない。
  const map = await views.map({ ...options, under: 'GPS' }, context);
  const ranking = await views.ranking({ ...options, under: 'GPS', limit: 100, offset: 0 }, context);
  expect(map.path).toBe('gps');
  expect(paths(ranking)).toEqual(paths(all).filter((path) => `${path}/`.startsWith('gps/')));
  expect(map.count).toBe(ranking.rows.reduce((total, { count }) => total + count, 0));
  const subscribers = await views.current({ kind: 'subscribers', under: 'gps', limit: 100, offset: 0 }, context);
  expect(paths(subscribers).every((path) => path?.startsWith('gps'))).toBe(true);
  await expect(async () => views.map({ ...options, under: 'ない' }, context)).toThrow();
});

test('ユーザーの図は学年で分け、選んだ学年の中だけに絞れる', async () => {
  const options = { ...month, kind: 'poster' } as const;
  const [crowd, all] = await Promise.all([
    views.crowd(options, context),
    views.ranking({ ...options, limit: 100, offset: 0 }, context),
  ]);
  const members = (name: string) =>
    (world.groups.find((group) => group.name === name)?.members ?? []).map(({ id }) => id).toSorted();
  const ids = ({ sections }: typeof crowd) => sections.flatMap(({ people }) => people.map(({ user }) => user.id));
  // 新しい学年から並べ、学年に入らない人とBotは最後に置く。
  expect(crowd.sections.map(({ name }) => name)).toEqual(['@24B', '@23B', 'その他', 'Bot']);
  for (const { name, people, count, previous, others, rest } of crowd.sections) {
    // 全員の顔と名前を描ききれる人数なので、残りはない。
    expect([others, rest]).toEqual([[], 0]);
    if (name?.startsWith('@')) expect(people.map(({ user }) => user.id).toSorted()).toEqual(members(name.slice(1)));
    const total = (key: 'count' | 'previous') => people.reduce((sum, person) => sum + (person[key] ?? 0), 0);
    expect(count).toBe(total('count'));
    // 前の期間にだけ投稿した人も、学年の増減に数える。
    expect(previous ?? 0).toBeGreaterThanOrEqual(total('previous'));
  }
  expect(ids(crowd).toSorted()).toEqual(all.rows.map(({ target }) => target.id).toSorted());
  expect([crowd.path, crowd.count]).toEqual([null, all.total]);

  const [inside, listed] = await Promise.all([
    views.crowd({ ...options, under: '@23b' }, context),
    views.ranking({ ...options, under: '@23b', limit: 100, offset: 0 }, context),
  ]);
  expect(inside.path).toBe('@23B');
  expect(ids(inside)).toEqual(listed.rows.map(({ target }) => target.id));
  expect(ids(inside).toSorted()).toEqual(members('23B'));
  const joined = await views.current({ kind: 'groups', under: '@23B', limit: 100, offset: 0 }, context);
  expect(joined.size).toBe(5);
  await expect(async () => views.crowd({ ...options, under: '@99B' }, context)).toThrow(NotFound);
});

test('スタンプの図は、期間を31列までに区切り、使われた数を四角の大きさにする', async () => {
  for (const period of ['24h', '7d', '30d', '90d', '2026', 'all']) {
    const options = { period, bots: false };
    const [trend, all] = await Promise.all([
      views.trend(options, context),
      views.ranking({ ...options, kind: 'stamp', limit: 100, offset: 0 }, context),
    ]);
    expect(trend.count).toBe(all.total);
    expect(trend.columns.length).toBeWithin(1, 32);
    trend.columns.forEach(({ start, end }, index) => {
      expect(end).toBe(trend.columns[index + 1]?.start ?? end);
      expect(end).toBeGreaterThan(start);
    });
    const stamps = trend.columns.flatMap((column) => column.stamps);
    expect(stamps.length).toBeGreaterThan(0);
    // 端数の日や月を除いても、描いた分の合計は全体を超えない。
    expect(stamps.reduce((sum, { count }) => sum + count, 0)).toBeLessThanOrEqual(all.total);
    const sorted = stamps.toSorted((a, b) => b.count - a.count);
    for (const shape of ['wide', 'narrow'] as const) {
      const sides = sorted.map((stamp) => stamp[shape][2]);
      expect(sides).toEqual(sides.toSorted((a, b) => b - a));
    }
  }
});

test('推移は、2週間までなら1時間ごとに、最後の1時間まで返す', async () => {
  const load = async (period: string) => {
    const view = await views.overview({ period, bots: false }, context);
    const { data } = view.series[0] ?? { data: { counts: [], total: -1 } };
    expect(data.counts).toHaveLength(bucketStarts(view).length);
    // 刻みを細かくしても、合計は変わらない。
    expect(data.counts.reduce((sum, count) => sum + count, 0)).toBe(data.total);
    return view;
  };
  const [week, fortnight, long, month] = await Promise.all(
    ['7d', '2026-11-01..2026-11-14', '30d', '2026-11'].map(load),
  );
  expect([week?.bucket, fortnight?.bucket, long?.bucket, month?.bucket]).toEqual(['hour', 'hour', 'day', 'day']);
  expect(week?.end).toBe((Math.floor(now / HOUR) + 1) * HOUR);
  expect(week?.partial).toBe(bucketStarts(week ?? { start: 0, end: 0, bucket: 'hour' }).length - 1);
  expect([fortnight?.partial, bucketStarts(fortnight ?? { start: 0, end: 0, bucket: 'hour' }).length]).toEqual([
    null,
    336,
  ]);
});

test('よく話している人やつけている人は、同じ条件の順位に並ぶものの分だけを返す', async () => {
  for (const kind of ['channel', 'stampChannel', 'stamp'] as const)
    for (const more of [
      {},
      { sort: 'rise' },
      ...(kind === 'stamp' ? [] : [{ under: 'gps' }]),
      ...(kind === 'stampChannel' ? [{ stamp: 'iine' }] : []),
    ] as const) {
      const params = { ...month, kind, limit: 3, offset: 1, ...more };
      const [{ rows }, people] = await Promise.all([views.ranking(params, context), views.people(params, context)]);
      expect(rows.length).toBeGreaterThan(0);
      expect(Object.keys(people).toSorted()).toEqual(rows.map(({ target }) => target.id).toSorted());
      for (const { users, size } of Object.values(people)) {
        expect(users.length).toBe(Math.min(7, size));
        expect(users[0]?.displayName).toBeTruthy();
      }
    }
});

test('地図で間の階層を省いたマスには、省いた階層の略した名前を添える', async () => {
  const map = await views.map({ period: 'all', bots: true, kind: 'channel' }, context);
  const parentOf = (path: string) => path.split('/').slice(0, -1).join('/');
  const check = (nodes: MapNode[], parent: string): number =>
    nodes.reduce((found, node) => {
      const skipped = node.path !== parent && parentOf(node.path) !== parent;
      expect([node.path, node.short !== undefined]).toEqual([node.path, skipped]);
      if (skipped) expect(node.short?.split('/')).toHaveLength(node.path.split('/').length - 1);
      return found + Number(skipped) + (node.nodes ? check(node.nodes, node.path) : 0);
    }, 0);
  expect(check(map.nodes, '')).toBeGreaterThan(0);
});

test('グループは、新しい順・大きい順・自分の入っているものだけで並べられる', async () => {
  const list = (sort: 'new' | 'size' | 'mine') => views.groups({ sort, limit: 100, offset: 0 }, context);
  const [recent, large, mine] = await Promise.all([list('new'), list('size'), list('mine')]);
  expect(recent.size).toBe(world.groups.length);
  expect(large.desks.map(({ count }) => count)).toEqual(
    world.groups.map(({ members }) => members.length).toSorted((a, b) => b - a),
  );
  const joined = world.groups.filter(({ members }) => members.some(({ id }) => id === idOf('user', 0)));
  expect(mine.size).toBe(joined.length);
  // 班の全員が入っているグループは、班と同じ会場になり、班に座っている人を重ねて出さない。
  const find = (name: string) => recent.desks.find((desk) => desk.name === name);
  const [host, red, blue] = ['camp_participants', 'camp_team_red', 'camp_team_blue'].map(find);
  expect([host?.hall, red?.hall, blue?.hall, find('23B')?.hall]).toEqual([true, true, true, false]);
  expect([host?.count, red?.members.length, blue?.members.length]).toEqual([8, 3, 2]);
  const seated = [...(red?.members ?? []), ...(blue?.members ?? [])].map(({ id }) => id);
  expect(host?.members.filter(({ id }) => seated.includes(id))).toEqual([]);
  for (const { count, members, crowd } of large.desks.filter(({ hall }) => !hall))
    expect(members.length + crowd.reduce((sum, [, dots]) => sum + dots, 0)).toBe(count);
});

test('タグは、番号だけが違うものを1つにまとめ、開くとすべて並べる', async () => {
  const list = (more: { sort?: 'size' | 'mine'; like?: string }) =>
    views.tags({ sort: 'size', limit: 100, offset: 0, ...more }, context);
  const all = await list({});
  const names = all.rows.map(({ name }) => name);
  // 数が少ないうち (「2025年」と「2026年」) は、まとめない。
  expect(names.toSorted()).toEqual(['2025年', '2026年', 'Rust', 'アルゴリズム', 'チーム5'].toSorted());
  expect(all.size).toBe(5);
  expect(all.rows.map(({ similar }) => similar).filter(Boolean)).toEqual([12]);
  // 全角の番号も、同じ種類とみなす。
  const similar = await list({ like: 'チーム５' });
  expect(similar.size).toBe(13);
  expect(similar.rows.map(({ name }) => name)).toContain('チーム３');
  expect(similar.rows.every((row) => row.similar === undefined)).toBe(true);
  // 人数が同じなら、番号の順に並べる。
  const numbers = similar.rows.map(({ name, count }) => [-count, Number(name.normalize('NFKC').replace(/\D/g, ''))]);
  expect(numbers).toEqual(numbers.toSorted(([a = 0, b = 0], [c = 0, d = 0]) => a - c || b - d));
  const mine = await list({ sort: 'mine' });
  expect(mine.rows.map(({ name }) => name).toSorted()).toEqual((world.tags.get(idOf('user', 0)) ?? []).toSorted());
  expect(mine.rows.find(({ name }) => name === 'Rust')).toMatchObject({ count: 2 });
});

test('人の集まりには、よく投稿している人の顔を先に並べる', async () => {
  const posts = await views.ranking({ period: 'all', bots: false, kind: 'poster', limit: 100, offset: 0 }, context);
  const order = posts.rows.map(({ target }) => target.id);
  const { desks } = await views.groups({ sort: 'size', limit: 5, offset: 0 }, context);
  for (const { members } of desks) {
    const places = members.map(({ id }) => order.indexOf(id));
    expect(places).toEqual(places.toSorted((a, b) => a - b));
  }
});

test('タグのついている人を求める', async () => {
  const names = (await views.tagged({ name: 'Rust' }, context)).map(({ name }) => name);
  expect(names.toSorted()).toEqual(['Bob', 'alice']);
  expect(await views.tagged({ name: '誰にもついていない' }, context)).toEqual([]);
});

test('全期間は、一番古い投稿から数え、人ごとの図はその人の最初の投稿から描く', async () => {
  const oldest = world.messages.filter(({ userId }) => userId === idOf('user', 0))[0];
  const old = Date.UTC(2015, 3, 10);
  await sql`UPDATE messages SET created_at = ${new Date(old)} WHERE id = ${oldest?.id ?? ''}`;
  await rebuildMonths([old, Date.parse(oldest?.createdAt ?? '')].map(monthOf));
  await publishState(now);
  await refreshState();

  const april = Date.UTC(2015, 2, 31, 15);
  const all = { period: 'all', bots: true } as const;
  const whole = await views.overview(all, context);
  expect(whole.start).toBe(april);
  expect(whole.series[0]?.data.total).toBe(world.messages.length);
  expect(whole.series[0]?.data.counts[0]).toBe(1);

  expect((await views.activity({ ...all, user: 'alice' }, context)).start).toBe(april);
  const later = await views.activity({ ...all, user: 'Bob' }, context);
  expect(bucketStarts(later)).toHaveLength(12);
  for (const { data } of later.series) {
    expect(data.counts).toHaveLength(12);
    expect(data.counts.reduce((sum, count) => sum + count, 0)).toBe(data.total);
  }
  expect(later.partial).toBe(11);
});
