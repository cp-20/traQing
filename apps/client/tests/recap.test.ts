import { describe, expect, test } from 'bun:test';
import { getActivity, parseYear, yearInJapan } from '../src/components/recap/activity';

describe('recapの年の扱い', () => {
  test('4桁の年以外はリクエストしない', () => {
    expect(parseYear('2024')).toBe(2024);
    for (const input of ['2024abc', '24', '0000', '2e03', '-123', undefined]) {
      expect(parseYear(input)).toBeNull();
    }
  });

  test('日本時間の元日から新しい年に切り替わる', () => {
    expect(yearInJapan(new Date('2024-12-31T14:59:59.999Z'))).toBe(2024);
    expect(yearInJapan(new Date('2024-12-31T15:00:00.000Z'))).toBe(2025);
  });
});

describe('投稿カレンダーと月別集計', () => {
  test('2月29日を含む連続投稿と最終日の投稿を数える', () => {
    const counts = Array<number>(366).fill(0);
    counts[58] = 1;
    counts[59] = 4;
    counts[60] = 2;
    counts[365] = 4;
    const result = getActivity(2024, counts);
    expect(result.activeDays).toBe(4);
    expect(result.longestStreak).toBe(3);
    expect(result.months).toEqual([0, 5, 2, 0, 0, 0, 0, 0, 0, 0, 0, 4]);
    expect(result.peak).toBe(59);
    expect(result.days[59].label).toBe('2月29日');
    expect(result.days[59].weekday).toBe(4);
    expect(result.days[365].label).toBe('12月31日');
  });

  test('土曜日に始まるうるう年の最後の日曜日も表示できる', () => {
    const result = getActivity(2028, Array(366).fill(1));
    expect(result.longestStreak).toBe(366);
    expect(result.days[365].weekday).toBe(0);
    expect(result.days[365].label).toBe('12月31日');
    expect(result.days[365].week).toBe(27);
  });

  test('投稿がない年の集計', () => {
    const result = getActivity(2025, Array(365).fill(0));
    expect(result.activeDays).toBe(0);
    expect(result.longestStreak).toBe(0);
    expect(result.months).toEqual(Array(12).fill(0));
  });
});
