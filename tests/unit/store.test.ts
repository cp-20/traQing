import { afterEach, describe, expect, setSystemTime, test } from 'bun:test';
import { recordKeys } from '@/client/lib/prefetch';
import { QueryError, QueryStore } from '@/client/lib/query';
import { queryKey, queryUrl } from '@/shared/queries';

afterEach(() => {
  setSystemTime();
});

test('同じ条件は、書いた順番によらず同じ鍵になる', () => {
  const a = queryKey('ranking', { period: '30d', bots: false, kind: 'poster', limit: 10 });
  const b = queryKey('ranking', { limit: 10, kind: 'poster', bots: false, period: '30d', user: undefined });
  expect(a).toBe(b);
  expect(queryUrl(a)).toBe('/api/q/ranking?bots=0&kind=poster&limit=10&period=30d');
  expect(queryKey('me', {})).toBe('me');
});

const createStore = () => {
  const requested: string[] = [];
  const answers = new Map<string, PromiseWithResolvers<unknown>>();
  const store = new QueryStore((key) => {
    requested.push(key);
    const answer = Promise.withResolvers<unknown>();
    answers.set(key, answer);
    return answer.promise;
  });
  const answer = async (key: string, value: unknown) => {
    if (value instanceof Error) answers.get(key)?.reject(value);
    else answers.get(key)?.resolve(value);
    await Bun.sleep(0);
  };
  return { store, requested, answer };
};

describe('問い合わせの結果の保管', () => {
  test('新しい間は問い合わせず、古くなったら前の結果を残したまま取り直す', async () => {
    const { store, requested, answer } = createStore();
    setSystemTime(new Date('2026-01-01T00:00:00Z'));
    store.ensure('a');
    store.ensure('a');
    expect(requested).toEqual(['a']);
    await answer('a', 1);
    store.ensure('a');
    expect(requested).toEqual(['a']);
    setSystemTime(new Date('2026-01-01T00:01:01Z'));
    store.ensure('a');
    expect(requested).toEqual(['a', 'a']);
    expect(store.read('a')?.data).toBe(1);
    await answer('a', 2);
    expect(store.read('a')?.data).toBe(2);
  });

  test('失敗したものは、やり直すまで問い合わせない', async () => {
    const { store, requested, answer } = createStore();
    store.ensure('a');
    await answer('a', new QueryError(502));
    expect(store.read('a')).toMatchObject({ error: 502, loading: false });
    store.ensure('a');
    expect(requested).toHaveLength(1);
    void store.fetch('a');
    await answer('a', 1);
    expect([store.read('a')?.data, store.read('a')?.error]).toEqual([1, undefined]);
  });

  test('HTMLの続きで届く予定のものは問い合わせない', () => {
    const { store, requested } = createStore();
    store.expect('a');
    store.ensure('a');
    expect(requested).toEqual([]);
    let notified = 0;
    const stop = store.subscribe('a', () => notified++);
    store.seed('a', 1);
    stop();
    store.seed('a', 2);
    expect(notified).toBe(1);
  });

  test('表示中のものだけを取り直す', () => {
    const { store, requested } = createStore();
    setSystemTime(new Date('2026-01-01T00:00:00Z'));
    store.seed('shown', 1);
    store.seed('hidden', 1);
    store.subscribe('shown', () => undefined);
    setSystemTime(new Date('2026-01-01T00:10:00Z'));
    store.refreshVisible();
    expect(requested).toEqual(['shown']);
  });

  test('操作で変わった結果は、表示中のものを書き換え、ほかは取り直させる', () => {
    const { store } = createStore();
    store.seed('me', { name: 'a' });
    store.seed('metrics', 1);
    store.subscribe('me', () => undefined);
    store.revise('me', (me) => ({ ...me, name: 'b' }));
    store.revise('metrics', (value) => value);
    expect(store.read('me')?.data).toEqual({ name: 'b' });
    expect(store.read('metrics')).toBeUndefined();
  });

  test('件数の上限を超えても、表示中のものは消さない', () => {
    const { store } = createStore();
    store.subscribe('shown', () => undefined);
    store.seed('shown', 1);
    for (let index = 0; index < 400; index++) store.seed(`other-${index}`, index);
    expect(store.read('shown')?.data).toBe(1);
    expect(store.read('other-0')).toBeUndefined();
    expect(store.read('other-399')?.data).toBe(399);
  });

  test('先読みは、描画で使った鍵がすべて揃うまで待つ', async () => {
    const { store, answer } = createStore();
    const { recorder, settled } = recordKeys(store);
    recorder.ensure('a');
    recorder.ensure('b');
    let done = false;
    const waiting = settled().then(() => {
      done = true;
    });
    await answer('a', 1);
    expect(done).toBe(false);
    await answer('b', new QueryError(500));
    await waiting;
    expect(done).toBe(true);
  });
});
