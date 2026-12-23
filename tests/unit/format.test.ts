import { describe, expect, test } from 'bun:test';
import { formatBytes, formatChange, formatCompact, formatCount, formatPercent, formatSeconds } from '@/shared/format';

describe('数の整形', () => {
  test('Intlと同じ結果になる', () => {
    const count = new Intl.NumberFormat('ja-JP');
    for (const value of [0, 1, 12, 999, 1000, 12_345, 999_999, 1_000_000, 1_234_567_890, 12.5, 1234.5, -1234]) {
      expect(formatCount(value)).toBe(count.format(value));
    }
    const percent = new Intl.NumberFormat('ja-JP', { style: 'percent', maximumFractionDigits: 1 });
    for (const value of [0, 0.001, 0.0123, 0.1, 0.123, 0.5, 0.999, 1, 1.5, 12.345, 123.4, -0.25]) {
      expect(formatPercent(value)).toBe(percent.format(value));
    }
  });
  test('読み込んだ時点でIntlを使わない', async () => {
    // 作るだけで時間がかかり、画面の最初の操作が遅れる。
    const source = await Array.fromAsync(new Bun.Glob('src/{shared,client}/**/*.{ts,tsx}').scan());
    for (const file of source) expect([file, /new Intl\./.test(await Bun.file(file).text())]).toEqual([file, false]);
  });
  test('とても小さい割合も0%にしない', () => {
    expect(formatPercent(0.0004)).toBe('0.04%');
    expect(formatPercent(0.000012)).toBe('0.001%');
    expect(formatPercent(0.00099)).toBe('0.1%');
  });
  test('大きい数を万と億で縮める', () => {
    expect([9999, 10_000, 12_345, 123_456, 99_999_999, 123_456_789, 2_345_678_900].map(formatCompact)).toEqual([
      '9,999',
      '1万',
      '1.2万',
      '12万',
      '10,000万',
      '1.2億',
      '23億',
    ]);
  });
});

test('変化は、割合と向きで表す', () => {
  expect(formatChange(150, 100)).toEqual({ direction: 'up', text: '+50.0%' });
  expect(formatChange(50, 100)).toEqual({ direction: 'down', text: '−50.0%' });
  expect(formatChange(10_004, 10_000)).toEqual({ direction: 'up', text: '+0.04%' });
  expect(formatChange(3, 3)).toEqual({ direction: 'flat', text: '±0' });
  // 桁の多い割合は、倍数で表す。
  expect(formatChange(999, 100)).toEqual({ direction: 'up', text: '+899.0%' });
  expect(formatChange(1000, 100)).toEqual({ direction: 'up', text: '10倍' });
  expect(formatChange(12_300, 3)).toEqual({ direction: 'up', text: '4,100倍' });
  // 比べる相手がなければ、差を出す。
  expect(formatChange(1200, 0)).toEqual({ direction: 'up', text: '+1,200' });
});

test('バイト数と長さを読みやすくする', () => {
  expect([0, 999, 1500, 1_234_567, 5e9, 5e12].map(formatBytes)).toEqual([
    '0B',
    '999B',
    '1.5KB',
    '1.23MB',
    '5GB',
    '5000GB',
  ]);
  expect([0, 5, 65.9, 3600].map(formatSeconds)).toEqual(['0:00', '0:05', '1:05', '60:00']);
});
