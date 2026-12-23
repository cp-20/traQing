import { Text } from './label';
import type { ComponentChildren } from 'preact';
import type { Query } from '../lib/query';
import { Icon } from './icon';

export const Retry = ({ onRetry }: { onRetry: () => void }) => (
  <div class="notice" role="alert">
    <p>取得できませんでした</p>
    <button type="button" class="button" onClick={onRetry}>
      <Icon name="refresh" />
      <Text>再試行</Text>
    </button>
  </div>
);

export const Empty = ({ children = '記録がありません' }: { children?: ComponentChildren }) => (
  <p class="notice">{children}</p>
);

type Props<T> = {
  query: Query<T>;
  // 届いたときに位置がずれないよう、結果と同じ高さのものを渡す。
  skeleton: ComponentChildren;
  children: (data: T) => ComponentChildren;
};

export const Load = <T,>({ query, skeleton, children }: Props<T>) => {
  if (query.data !== undefined) {
    return (
      <div class="load" aria-busy={query.stale}>
        {children(query.data)}
      </div>
    );
  }
  // 読み込み直しても変わらないので、やり直すボタンは出さない。
  if (query.error === 404) return <Empty>見つかりませんでした</Empty>;
  if (query.error !== undefined) return <Retry onRetry={query.retry} />;
  return (
    <div class="load" role="status" aria-label="読み込んでいます">
      {skeleton}
    </div>
  );
};
