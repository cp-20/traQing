import type { Sort } from '@/shared/types';
import { useSearchState } from '../lib/use-search-state';
import { type Option, Segmented } from './tabs';

const options: Option<Sort>[] = [
  { value: 'count', label: '多い順', icon: 'ordered' },
  { value: 'rise', label: '伸びた順', icon: 'rise' },
];

// 並び順はURLに残す。前の期間がないときは、伸びを比べられないので選べない。
export const useSort = (comparable: boolean) => {
  const { search, update } = useSearchState();
  const sort = (comparable && options.find(({ value }) => value === search.get('sort'))?.value) || 'count';
  const control = comparable && (
    <Segmented
      label="並び順"
      value={sort}
      options={options}
      onChange={(next) => update({ sort: next === 'count' ? undefined : next, page: undefined })}
    />
  );
  return { sort, control };
};
