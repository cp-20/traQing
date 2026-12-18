import { Button, Select, Skeleton } from '@mantine/core';
import { useIntersection } from '@mantine/hooks';
import { type FC, useEffect, useMemo, useState } from 'react';
import { TraqMessage } from '@/components/messages/TraqMessage';
import { StampImage } from '@/components/StampImage';
import { useMessageStamps } from '@/hooks/useMessageStamps';
import { type Recap, useRecapHighlights } from '@/hooks/useRecap';
import { formatCount } from './activity';
import { type CommonRecapComponentProps, Retry } from './common';

const Posts: FC<{ items: Recap['highlights']; stampId: string }> = ({ items, stampId }) => {
  const [expanded, setExpanded] = useState(false);
  if (!items.length) return <p className="recap-muted">このスタンプがついた投稿はありません。</p>;
  return (
    <div className="space-y-3">
      {(expanded ? items : items.slice(0, 3)).map(({ message, count }) => (
        <TraqMessage
          key={message}
          messageId={message}
          annotation={
            <span className="recap-accent inline-flex items-center gap-1 font-semibold">
              {stampId && <StampImage stampId={stampId} size={20} />}
              {formatCount(count)}件
            </span>
          }
        />
      ))}
      {items.length > 3 && (
        <Button variant="default" fullWidth aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {expanded ? '上位3件に戻す' : `残り${items.length - 3}件を見る`}
        </Button>
      )}
    </div>
  );
};

export const HighlightedMessages: FC<CommonRecapComponentProps & { data: Recap }> = ({ userId, year, data }) => {
  const { getStamp, stamps } = useMessageStamps();
  const [stampId, setStampId] = useState('');
  const { ref, entry } = useIntersection({ rootMargin: '400px' });
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (entry?.isIntersecting) setVisible(true);
  }, [entry?.isIntersecting]);

  const choices = useMemo(
    () => (visible && stamps ? stamps.map((s) => ({ value: s.id, label: s.name })) : []),
    [visible, stamps],
  );
  const filtered = useRecapHighlights({ userId, year }, stampId);
  const items = stampId ? filtered.data : data.highlights;
  return (
    <section ref={ref} className="recap-highlights">
      <div className="recap-heading">
        <h2>注目の投稿</h2>
        <span className="recap-muted text-sm">{year}年にもらったリアクション順</span>
      </div>
      <fieldset className="recap-filters" aria-label="スタンプで投稿を絞り込む">
        <Button
          size="sm"
          variant={stampId ? 'default' : 'light'}
          aria-pressed={!stampId}
          onClick={() => setStampId('')}
        >
          すべて
        </Button>
        {data.receivedStamps.map(({ stamp }) => {
          const info = getStamp(stamp);
          if (!info) return null;
          return (
            <button
              key={stamp}
              type="button"
              aria-label={`:${info.name}: で絞り込む`}
              aria-pressed={stampId === stamp}
              onClick={() => setStampId(stamp)}
            >
              <StampImage stampId={stamp} />
            </button>
          );
        })}
        <Select
          className="recap-stamp-search"
          aria-label="スタンプ名で絞り込む"
          placeholder="スタンプを検索"
          searchable
          clearable
          clearButtonProps={{ 'aria-label': '絞り込みを解除' }}
          nothingFoundMessage="スタンプが見つかりません"
          limit={12}
          data={choices}
          value={stampId || null}
          onChange={(id) => setStampId(id ?? '')}
          renderOption={({ option }) => (
            <>
              <StampImage stampId={option.value} size={20} />
              <span className="truncate">{option.label}</span>
            </>
          )}
        />
      </fieldset>
      {stampId && <p className="recap-muted text-sm mb-3 break-all">:{getStamp(stampId)?.name}: がついた投稿</p>}
      {filtered.error ? (
        <Retry onRetry={() => filtered.mutate()} />
      ) : visible && items ? (
        <Posts key={stampId} items={items} stampId={stampId} />
      ) : (
        <Skeleton height={132} />
      )}
    </section>
  );
};
