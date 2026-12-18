import { describe, expect, test } from 'bun:test';
import { formatYearChange, getActivity, parseYear, yearInJapan } from '../src/components/recap/activity';

describe('年間の記録の前年比', () => {
  test('前年を分母に増減の向きと割合を表示する', () => {
    expect(formatYearChange(5, 4)).toBe('前年比 +25%');
    expect(formatYearChange(2, 3)).toBe('前年比 −33.3%');
    expect(formatYearChange(0, 10)).toBe('前年比 −100%');
    expect(formatYearChange(12, 12)).toBe('前年比 0%');
  });

  test('丸めて0%になる差も区別し、前年がゼロなら割合を出さない', () => {
    expect(formatYearChange(10001, 10000)).toBe('前年比 +0.01%');
    expect(formatYearChange(9999, 10000)).toBe('前年比 −0.01%');
    expect(formatYearChange(100, 0)).toBe('前年実績なし');
    expect(formatYearChange(0, 0)).toBe('前年実績なし');
  });
});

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
  test('少数の投稿を最大階調と区別し、投稿のない日だけを0にする', () => {
    const counts = [0, 1, 25, 50, 75, 100];
    expect(getActivity(2024, counts).days.map((day) => day.level)).toEqual([0, 1, 1, 2, 3, 4]);
  });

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
    expect(result.days[0].level).toBe(0);
    expect(result.days[59].level).toBe(4);
    expect(result.days[60].level).toBeLessThan(result.days[59].level);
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
    expect(result.days.every((day) => day.level === 0)).toBe(true);
    expect(result.months).toEqual(Array(12).fill(0));
  });
});
