import type { Sort } from '@/shared/types';
import { useSearchState } from '../lib/use-search-state';
import { type Option, Segmented } from './tabs';

const options: Option<Sort>[] = [
  { value: 'count', label: '多い順', icon: 'ordered' },
  { value: 'rise', label: '伸びた順', icon: 'rise' },
  { value: 'new', label: '新しい順', icon: 'clock' },
];

// 並び順はURLに残す。前の期間がないときは、伸びを比べられないので選べない。
export const useSort = (choices: Sort[], comparable: boolean) => {
  const { search, update } = useSearchState();
  const available = options.filter(({ value }) => choices.includes(value) && (value !== 'rise' || comparable));
  const sort = available.find(({ value }) => value === search.get('sort'))?.value ?? 'count';
  const control =
    available.length > 1 ? (
      <Segmented
        label="並び順"
        value={sort}
        options={available}
        onChange={(next) => update({ sort: next === 'count' ? undefined : next, page: undefined })}
      />
    ) : null;
  return { sort, control };
};
