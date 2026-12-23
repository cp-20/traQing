import { describe, expect, test } from 'bun:test';
import {
  bucketStarts,
  type Period,
  hasPrevious,
  parsePeriod,
  periodLabel,
  resolvePeriod,
  shiftPeriod,
} from '@/shared/period';

const jst = (value: string) => Date.parse(`${value}+09:00`);
const iso = (time: number) => new Date(time + 9 * 3_600_000).toISOString().slice(0, 16);
const now = jst('2026-12-23T03:15:00');
const since = jst('2015-04-01T00:00:00');
const resolve = (period: string, syncedAt = now) => resolvePeriod(period as Period, { since, syncedAt });
const range = (period: string, at = now) => {
  const { start, end, previous, bucket, ongoing } = resolve(period, at);
  return {
    start: iso(start),
    end: iso(end),
    previous: previous && [iso(previous.start), iso(previous.end)],
    bucket,
    ongoing,
  };
};

describe('parsePeriod', () => {
  test.each(['24h', '7d', '30d', '90d', '365d', 'all', '2026', '2026-12', '2026-12-01', '2026-12-01..2026-12-15'])(
    '%s はそのまま使える',
    (value) => expect(parsePeriod(value)).toBe(value as Period),
  );

  test.each([
    ['2026-01-01..2026-12-31', '2026'],
    ['2026-02-01..2026-02-28', '2026-02'],
    ['2026-02-03..2026-02-03', '2026-02-03'],
  ])('%s は %s にそろえる', (value, expected) => expect(parsePeriod(value)).toBe(expected as Period));

  test.each([
    '',
    '8d',
    '2026-13',
    '2026-02-30',
    '2026-12-15..2026-12-01',
    '2026-1-1',
    '1999',
    '2026-12-01..',
    '2026-01-01..2026-01-02..2026-01-03',
    'constructor',
    '__proto__',
  ])('%p は受け付けない', (value) => expect(parsePeriod(value)).toBeUndefined());
});

describe('resolvePeriod', () => {
  test('過去7日間は今日を含む7日で、前の7日間は同じ時刻までと比べる', () => {
    expect(range('7d')).toEqual({
      start: '2026-12-17T00:00',
      end: '2026-12-24T00:00',
      previous: ['2026-12-10T00:00', '2026-12-16T03:15'],
      bucket: 'day',
      ongoing: true,
    });
  });

  test('日本時間の0時から9時は、UTCの日付ではなく日本の日付に入る', () => {
    expect(range('7d', jst('2026-12-23T00:00:00')).start).toBe('2026-12-17T00:00');
    expect(range('7d', jst('2026-12-22T23:59:59')).start).toBe('2026-12-16T00:00');
  });

  test('終わった年は1年全体を比べ、今年は同じ日までを比べる', () => {
    expect(range('2025')).toMatchObject({ previous: ['2024-01-01T00:00', '2025-01-01T00:00'], ongoing: false });
    expect(range('2026')).toMatchObject({ previous: ['2025-01-01T00:00', '2025-12-23T03:15'], ongoing: true });
  });

  test('長い月の終わりでも、比較の範囲が前の月をはみ出さない', () => {
    expect(range('2026-03', jst('2026-03-31T12:00:00')).previous).toEqual(['2026-02-01T00:00', '2026-03-01T00:00']);
  });

  test('まだ始まっていない期間と全期間には、比べる相手がない', () => {
    expect(range('2027').previous).toBeNull();
    expect(range('all').previous).toBeNull();
  });

  test('全期間は、データの始まりから今日の終わりまで', () => {
    expect(range('all')).toMatchObject({ start: '2015-04-01T00:00', end: '2026-12-24T00:00', bucket: 'month' });
  });

  test('過去24時間は1時間刻みの24区間になる', () => {
    const resolved = resolve('24h');
    expect(bucketStarts(resolved)).toHaveLength(24);
    expect(range('24h')).toMatchObject({ start: '2026-12-22T04:00', end: '2026-12-23T04:00', bucket: 'hour' });
  });

  test('同期されるまで範囲は変わらない', () => {
    expect(resolve('30d')).toEqual(resolve('30d'));
  });
});

test('bucketStartsはうるう年と月の長さを数える', () => {
  expect(bucketStarts(resolve('2024'))).toHaveLength(366);
  expect(bucketStarts(resolve('2026-02'))).toHaveLength(28);
  expect(bucketStarts(resolve('all')).slice(-1).map(iso)).toEqual(['2026-12-01T00:00']);
});

describe('shiftPeriod', () => {
  test.each([
    ['7d', -1, '2026-12-10..2026-12-16'],
    ['2026-12-10..2026-12-16', 1, '7d'],
    ['7d', 1, undefined],
    ['2026', -1, '2025'],
    ['2025', 1, '2026'],
    ['2026', 1, undefined],
    ['2026-01', -1, '2025-12'],
    ['2026-03-01', -1, '2026-02-28'],
    ['24h', -1, '2026-12-22'],
    ['all', -1, undefined],
    ['2015', -1, undefined],
  ] as const)('%s を %d 動かすと %p', (period, direction, expected) => {
    expect(shiftPeriod(period as Period, direction, now)).toBe(expected as Period | undefined);
  });

  test('戻ってから進むと、どの期間も元に戻る', () => {
    for (const period of ['7d', '30d', '90d', '365d', '2025', '2025-03', '2025-03-01', '2025-03-03..2025-03-09']) {
      const back = shiftPeriod(period as Period, -1, now);
      expect(back && shiftPeriod(back, 1, now)).toBe(period as Period);
    }
  });
});

test('表示名', () => {
  expect(periodLabel('2026-12' as Period)).toBe('2026年12月');
  expect(periodLabel('2026-12-01..2026-12-15' as Period)).toBe('2026年12/1〜12/15');
  expect(periodLabel('2025-12-25..2026-01-05' as Period)).toBe('2025/12/25〜2026/1/5');
});

test('比べる相手の期間があるかは、集計の範囲の計算と一致する', () => {
  for (const period of ['24h', '7d', '365d', 'all', '2026', '2026-11', '2026-12-01..2026-12-15'] as Period[])
    expect([period, hasPrevious(period)]).toEqual([period, range(period).previous !== null]);
});
