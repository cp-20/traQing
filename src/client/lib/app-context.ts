import { createContext } from 'preact';
import { useContext, useEffect } from 'preact/hooks';
import { defaultFilter, type Filter, withFilter } from '@/shared/filter';
import type { Me } from '@/shared/types';
import { canonicalPath } from './canonical';
import type { Store } from './query';

export type Theme = 'light' | 'dark' | 'auto';

// HTMLに埋め込んで、サーバーからクライアントに渡すもの。
export type Boot = {
  me: Me;
  syncedAt: number;
  remembered: Filter;
  theme: Theme;
  // traQing自身のURL。
  origin: string;
  traqOrigin: string;
  imageOrigin: string;
};

export type Location = { pathname: string; search: string };

// 画面が決める、HTTPの応答とdocumentの情報。サーバーでは描画のあとに読み取る。
export type Head = {
  set: (title: string, status?: number) => void;
  // 大文字と小文字が違うURLを、正式な表記に置き換える。
  canonicalize: (pathname: string) => void;
};

export type App = Boot & {
  store: Store;
  head: Head;
  location: Location;
  filter: Filter;
  setFilter: (filter: Filter) => void;
  // fromは、新しい配色を広げ始める場所。
  setTheme: (theme: Theme) => void;
};

// 選んだばかりの条件。画面全体に行き渡る前に、選択の結果だけを先に表示するために使う。
export const ChosenFilter = createContext<Filter | undefined>(undefined);

export const AppContext = createContext<App>({ filter: defaultFilter } as App);
export const useApp = () => useContext(AppContext);

// 画面の中のリンクに、今の期間とBotの扱いを引き継ぐ。periodを渡すと、その期間に絞って開く。
export const useHref = () => {
  const { filter, remembered } = useApp();
  return (path: string, period = filter.period) => withFilter(path, { ...filter, period }, remembered);
};

// サーバーでは効果が動かないため、描画中に伝える。
const useHead = (apply: () => void, key: string) => {
  if (typeof document === 'undefined') apply();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- 内容が変わったときだけ伝える
  useEffect(apply, [key]);
};

export const useTitle = (title: string, status = 200) => {
  const { head } = useApp();
  useHead(() => head.set(title, status), `${status} ${title}`);
};

// nameは、URLの2つ目以降の区切りに入る正式な名前。まだ分からない間はundefinedを渡す。
export const useCanonical = (names: string[] | undefined) => {
  const { head, location } = useApp();
  const path = names ? canonicalPath(location.pathname, names) : location.pathname;
  useHead(() => {
    if (path !== location.pathname) head.canonicalize(path);
  }, path);
};
