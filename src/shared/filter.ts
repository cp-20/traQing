import { defaultPeriod, type Period, parsePeriod } from './period';

// 期間とBotの扱いは全画面で共通。URLのクエリを正とし、書かれていない項目は前回の選択 (Cookie) を使う。
export type Filter = { period: Period; bots: boolean };

export const defaultFilter: Filter = { period: defaultPeriod, bots: false };
export const filterCookie = 'traqing-filter';

const parseBots = (value: string | null) => (value === '1' ? true : value === '0' ? false : undefined);

export const parseFilter = (search: URLSearchParams, remembered: Filter = defaultFilter): Filter => ({
  period: parsePeriod(search.get('period')) ?? remembered.period,
  bots: parseBots(search.get('bots')) ?? remembered.bots,
});

export const parseFilterCookie = (value: string | undefined): Filter =>
  parseFilter(new URLSearchParams(value ?? ''), defaultFilter);

export const formatFilterCookie = ({ period, bots }: Filter) => `period=${period}&bots=${bots ? 1 : 0}`;

export const sameFilter = (a: Filter, b: Filter) => a.period === b.period && a.bots === b.bots;

// 前回の選択も既定値のままなら書かない。それ以外は書くので、URLは開いた人の設定によらず同じ内容になる。
export const applyFilter = (search: URLSearchParams, filter: Filter, remembered: Filter): URLSearchParams => {
  const next = new URLSearchParams(search);
  next.delete('period');
  next.delete('bots');
  if (!sameFilter(filter, defaultFilter) || !sameFilter(remembered, defaultFilter)) {
    next.set('period', filter.period);
    next.set('bots', filter.bots ? '1' : '0');
  }
  return next;
};

export const withFilter = (href: string, filter: Filter, remembered: Filter): string => {
  const [path = '/', query = ''] = href.split('?');
  const search = applyFilter(new URLSearchParams(query), filter, remembered).toString();
  return search ? `${path}?${search}` : path;
};
