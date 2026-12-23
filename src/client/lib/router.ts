import type { ComponentType } from 'preact';

export type PageProps = { params: Record<string, string>; search: URLSearchParams };
export type PageModule = { default: ComponentType<PageProps> };

export type Route = {
  // 「:」で始まる部分は1つの区切り、末尾の「*」は残り全部に当てはまる。
  path: string;
  // ビルド結果から先読みするファイルを探すための、画面のファイル名。
  file: string;
  load: () => Promise<PageModule>;
  // 期間とBotの絞り込みが効く画面か。
  filtered: boolean;
  page?: ComponentType<PageProps>;
};

export type Match = { route: Route; params: Record<string, string> };

const decode = (segment: string) => {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
};

const matchPath = (pattern: string, pathname: string) => {
  const names = pattern.split('/').slice(1);
  const segments = pathname.replace(/\/+$/, '').split('/').slice(1);
  const params: Record<string, string> = {};
  for (const [index, name] of names.entries()) {
    if (name === '*') {
      const rest = segments.slice(index);
      if (rest.length === 0) return undefined;
      params.rest = rest.map(decode).join('/');
      return params;
    }
    const segment = segments[index];
    if (segment === undefined) return name === '' ? params : undefined;
    if (name.startsWith(':')) params[name.slice(1)] = decode(segment);
    // URLの固定部分は、大文字と小文字を区別しない。
    else if (segment.toLowerCase() !== name) return undefined;
  }
  return segments.length > names.length ? undefined : params;
};

export const matchRoute = (routes: Route[], pathname: string): Match | undefined => {
  for (const route of routes) {
    const params = matchPath(route.path, pathname);
    if (params) return { route, params };
  }
  return undefined;
};

export const loadPage = async (route: Route) => {
  route.page ??= (await route.load()).default;
  return route.page;
};
