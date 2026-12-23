import type { ComponentChildren } from 'preact';
import { NotFound } from '../pages/not-found';
import type { Query } from '../lib/query';
import { Retry } from './load';

type Props<T> = { query: Query<T>; title: string; children: ComponentChildren };

// 名前から対象を引けなかったときは、画面全体を「見つかりません」にする。
export const Existing = <T,>({ query, title, children }: Props<T>) => {
  if (query.error === 404) return <NotFound title={title} />;
  if (query.error !== undefined && !query.data) return <Retry onRetry={query.retry} />;
  return <>{children}</>;
};
