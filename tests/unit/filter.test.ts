import { describe, expect, test } from 'bun:test';
import { defaultFilter, formatFilterCookie, parseFilter, parseFilterCookie, withFilter } from '@/shared/filter';
import type { Period } from '@/shared/period';

const filter = (period: string, bots: boolean) => ({ period: period as Period, bots });

describe('parseFilter', () => {
  test('既定ではBotを除いた過去30日間', () => {
    expect(parseFilter(new URLSearchParams())).toEqual(filter('30d', false));
  });
  test('URLに書かれた項目を優先し、ない項目は前回の選択を使う', () => {
    expect(parseFilter(new URLSearchParams('period=2025'), filter('7d', true))).toEqual(filter('2025', true));
    expect(parseFilter(new URLSearchParams('bots=0'), filter('7d', true))).toEqual(filter('7d', false));
  });
  test('壊れた値は無視する', () => {
    expect(parseFilter(new URLSearchParams('period=x&bots=yes'))).toEqual(defaultFilter);
    expect(parseFilterCookie('%%%')).toEqual(defaultFilter);
  });
  test('Cookieに書いて読み戻すと同じになる', () => {
    expect(parseFilterCookie(formatFilterCookie(filter('2026-12-01..2026-12-15', true)))).toEqual(
      filter('2026-12-01..2026-12-15', true),
    );
  });
});

describe('withFilter', () => {
  test('既定値はURLに書かない', () => {
    expect(withFilter('/users?period=7d&bots=1', defaultFilter, defaultFilter)).toBe('/users');
  });
  test('どんな条件でも、開いた先で同じ条件になる', () => {
    // 前回の選択が既定値でないときに省くと、開いた先では前回の選択になってしまう。
    const filters = [defaultFilter, filter('7d', false), filter('30d', true), filter('2026', true)];
    for (const shown of filters)
      for (const remembered of filters) {
        const [, query = ''] = withFilter('/users', shown, remembered).split('?');
        expect(parseFilter(new URLSearchParams(query), remembered)).toEqual(shown);
      }
  });
  test('ほかのクエリを残して書き換える', () => {
    expect(withFilter('/messages?stamp=w', filter('7d', false), defaultFilter)).toBe(
      '/messages?stamp=w&period=7d&bots=0',
    );
  });
});
