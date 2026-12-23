import { applyFilter } from '@/shared/filter';
import { useApp } from './app-context';
import { navigate } from './navigation';

// 画面の状態をURLのクエリに置く。再読み込みや共有をしても、同じ表示になる。
export const useSearchState = () => {
  const { location, filter, remembered } = useApp();
  const search = new URLSearchParams(location.search);
  const link = (changes: Record<string, string | undefined>) => {
    const next = new URLSearchParams(location.search);
    for (const [key, value] of Object.entries(changes)) {
      if (value === undefined || value === '') next.delete(key);
      else next.set(key, value);
    }
    const query = applyFilter(next, filter, remembered).toString();
    return query ? `${location.pathname}?${query}` : location.pathname;
  };
  const update = (changes: Record<string, string | undefined>, options: { replace?: boolean } = {}) =>
    void navigate(link(changes), { keepScroll: true, ...options });
  return { search, link, update };
};

export const usePage = (limit: number) => {
  const { search, update } = useSearchState();
  const page = Math.max(1, Math.floor(Number(search.get('page'))) || 1);
  return {
    limit,
    offset: (page - 1) * limit,
    onMove: (offset: number) => update({ page: offset > 0 ? String(offset / limit + 1) : undefined }),
  };
};
