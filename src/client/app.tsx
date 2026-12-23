import { type ComponentType, render } from 'preact';
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import {
  applyFilter,
  type Filter,
  filterCookie,
  formatFilterCookie,
  parseFilter,
  parseFilterCookie,
} from '@/shared/filter';
import {
  type App as AppValue,
  AppContext,
  type Boot,
  ChosenFilter,
  type Head,
  type Location,
  type Theme,
} from './lib/app-context';
import { connectNavigation } from './lib/navigation';
import { painted } from './lib/painted';
import { recordKeys } from './lib/prefetch';
import type { Store } from './lib/query';
import { loadPage, type PageProps } from './lib/router';
import { enterEntry, impliedOf, newEntry, positionOf } from './lib/scroll';
import { findPage } from './routes';
import { menuId, Shell } from './shell';

export const themeCookie = 'traqing-theme';

const remember = (name: string, value: string) => {
  document.cookie = `${name}=${encodeURIComponent(value)}; path=/; max-age=31536000; samesite=lax`;
};

// データが揃うまで、前の画面のまま待つ長さ。これより速い応答では、読み込み中の表示を挟まない。
const patience = 120;

const Page = ({ location }: { location: Location }) => {
  const { route, params } = findPage(location.pathname);
  const Component = route.page as ComponentType<PageProps>;
  return <Component params={params} search={new URLSearchParams(location.search)} />;
};

type Props = {
  boot: Boot;
  store: Store;
  head: Head;
  location: Location;
  // 応答に付いた、最新の集計の時刻を受け取る。
  onSync?: (listener: (syncedAt: number) => void) => void;
};

export const App = ({ boot, store, head, location: initial, onSync }: Props) => {
  const [location, setLocation] = useState(initial);
  const [remembered, setRemembered] = useState(boot.remembered);
  // 期間の書かれていないURLが表す条件。履歴を戻ったときは、最新の選択ではなく、その画面を開いたときのものにする。
  const [implied, setImplied] = useState(boot.remembered);
  const [chosen, setChosen] = useState<Filter>();
  const [theme, setTheme] = useState(boot.theme);
  const [syncedAt, setSyncedAt] = useState(boot.syncedAt);
  const [silentHead] = useState<Head>(() => ({ set: () => undefined, canonicalize: () => undefined }));
  const scroll = useRef<number | undefined>(undefined);
  const latest = useRef(0);
  const latestFilter = useRef<Filter | undefined>(undefined);
  const current = useRef(location);
  current.current = location;

  const filterOf = useCallback((search: string) => parseFilter(new URLSearchParams(search), implied), [implied]);

  const latestImplied = useRef(implied);
  latestImplied.current = implied;

  const moveTo = useCallback((next: Location, options: { replace?: boolean; keepScroll?: boolean }) => {
    const url = `${next.pathname}${next.search}`;
    if (options.replace) history.replaceState(history.state, '', url);
    else history.pushState(newEntry(formatFilterCookie(latestImplied.current)), '', url);
    if (!options.keepScroll) scroll.current = 0;
    setLocation(next);
  }, []);

  const setFilter = useCallback(
    async (filter: Filter) => {
      latestFilter.current = filter;
      remember(filterCookie, formatFilterCookie(filter));
      setChosen(filter);
      await painted();
      // 続けて選び直されたら、最後の条件だけを使う。
      if (latestFilter.current !== filter) return;
      setChosen(undefined);
      setRemembered(filter);
      setImplied(filter);
      latestImplied.current = filter;
      // 待つ間に画面を移っていたら、移った先に当てはめる。
      const { pathname, search } = current.current;
      const params = new URLSearchParams(search);
      params.delete('page');
      const query = applyFilter(params, filter, filter).toString();
      moveTo({ pathname, search: query && `?${query}` }, { keepScroll: true });
    },
    [moveTo],
  );

  const context = useMemo<AppValue>(
    () => ({
      ...boot,
      syncedAt,
      remembered,
      theme,
      store,
      location,
      filter: filterOf(location.search),
      head,
      setFilter: (filter) => void setFilter(filter),
      setTheme: (next: Theme) => {
        remember(themeCookie, next);
        document.documentElement.dataset.theme = next;
        setTheme(next);
      },
    }),
    [boot, syncedAt, remembered, theme, store, location, filterOf, head, setFilter],
  );

  // 画面を表示せずに1度描画し、必要な問い合わせだけを始める。画面ごとに先読みの一覧を書かずに済む。
  const prepare = async (next: Location) => {
    const { route } = findPage(next.pathname);
    await loadPage(route);
    const { recorder, settled } = recordKeys(store);
    const container = document.createElement('div');
    render(
      <AppContext.Provider
        value={{ ...context, store: recorder, head: silentHead, location: next, filter: filterOf(next.search) }}
      >
        <Page location={next} />
      </AppContext.Provider>,
      container,
    );
    render(null, container);
    return settled;
  };

  const navigate = async (href: string, options: { replace?: boolean; keepScroll?: boolean }) => {
    const { pathname, search } = new URL(href, window.location.href);
    const next = { pathname, search };
    const turn = ++latest.current;
    if (pathname === location.pathname && search === location.search) {
      window.scrollTo({ top: 0 });
      return;
    }
    await painted();
    if (turn !== latest.current) return;
    if (pathname !== location.pathname) {
      const settled = await prepare(next);
      await Promise.race([settled(), new Promise((resolve) => setTimeout(resolve, patience))]);
      // 待つ間に別の画面へ移動していたら、後の操作を優先する。
      if (turn !== latest.current) return;
    }
    moveTo(next, options);
  };

  const prefetched = useRef(new Map<string, number>());
  const prefetch = (href: string) => {
    const { pathname, search } = new URL(href, window.location.href);
    const key = `${pathname}${search}`;
    if (key === `${location.pathname}${location.search}`) return;
    if (Date.now() - (prefetched.current.get(key) ?? 0) < 60_000) return;
    prefetched.current.set(key, Date.now());
    // 先読みに失敗しても、移動したときにやり直す。
    painted()
      .then(() => prepare({ pathname, search }))
      .catch(() => prefetched.current.delete(key));
  };

  useLayoutEffect(() => connectNavigation({ navigate, prefetch }));

  useLayoutEffect(() => {
    onSync?.((next) => setSyncedAt((current) => Math.max(current, next)));
    const onPopState = async (event: PopStateEvent) => {
      const turn = ++latest.current;
      const { pathname, search } = window.location;
      await loadPage(findPage(pathname).route);
      if (turn !== latest.current) return;
      scroll.current = positionOf(event.state);
      const saved = impliedOf(event.state);
      setImplied(saved === undefined ? boot.remembered : parseFilterCookie(saved));
      setLocation({ pathname, search });
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [onSync, boot]);

  const path = useRef(location.pathname);
  useLayoutEffect(() => {
    enterEntry(scroll.current);
    scroll.current = undefined;
    if (path.current !== location.pathname) {
      path.current = location.pathname;
      document.getElementById(menuId)?.hidePopover?.();
      // 読み上げとキーボード操作が、新しい画面の先頭から始まるようにする。
      document.getElementById('main')?.focus({ preventScroll: true });
    }
  }, [location]);

  const { filtered } = findPage(location.pathname).route;
  const page = useMemo(() => <Page key={location.pathname} location={location} />, [location]);
  return (
    <AppContext.Provider value={context}>
      <ChosenFilter.Provider value={chosen}>
        <Shell filtered={filtered}>{page}</Shell>
      </ChosenFilter.Provider>
    </AppContext.Provider>
  );
};
