import { Skeleton } from '@mantine/core';
import { IconHeart, IconMessage, IconMoodPlus, IconTextSize } from '@tabler/icons-react';
import type { FC } from 'react';
import { Card } from '@/components/Card';
import { RankingIcon } from '@/components/RankingIcon';
import { getTrendStyle } from '@/components/stats/trend';
import { type Recap, useRecapComparison } from '@/hooks/useRecap';
import { formatCount, formatYearChange } from './activity';
import { type CommonRecapComponentProps, Retry } from './common';

const metrics = [
  { field: 'messages', label: '投稿数', unit: '件', Icon: IconMessage },
  { field: 'characters', label: '投稿した文字数', unit: '文字', Icon: IconTextSize },
  { field: 'given', label: 'つけたリアクション', unit: '件', Icon: IconMoodPlus },
  { field: 'received', label: 'もらったリアクション', unit: '件', Icon: IconHeart },
] as const;

const YearChange: FC<{ current: number; previous: number }> = ({ current, previous }) => {
  const change = formatYearChange(current, previous);
  if (change === null) return <span>前年実績なし</span>;
  const { Icon, color } = getTrendStyle(current - previous);
  return (
    <span className="gap-1">
      前年比{' '}
      <span className="recap-change" data-color={color}>
        {change}
        <Icon size={14} stroke={2} aria-hidden />
      </span>
    </span>
  );
};

const Rank: FC<{ value: number | null | undefined }> = ({ value }) => {
  if (value === undefined) return <Skeleton height={14} width={68} />;
  if (value === null) return <span>順位なし</span>;
  return (
    <span className="inline-flex items-center gap-1">
      {value <= 3 && <RankingIcon rank={value} size={16} />}
      全体{formatCount(value)}位
    </span>
  );
};

export const RecapStats: FC<CommonRecapComponentProps & { data?: Recap }> = ({ data, userId, year }) => {
  const comparison = useRecapComparison({ userId, year }, true);
  const failed = comparison.error && !comparison.data;
  return (
    <Card>
      <div className="recap-heading">
        <h2>年間の記録</h2>
      </div>
      <dl className="recap-metrics" aria-busy={!data || comparison.isLoading}>
        {metrics.map(({ field, label, unit, Icon }) => (
          <div key={field} className="min-w-0">
            <dt className="flex items-center gap-1.5 text-sm font-medium">
              <Icon size={18} className="recap-accent shrink-0" aria-hidden />
              {label}
            </dt>
            <dd className="recap-total">
              {data ? (
                <>
                  <strong>{formatCount(data.current[field])}</strong>
                  <span className="text-sm">{unit}</span>
                </>
              ) : (
                <Skeleton height="0.95em" width="55%" />
              )}
            </dd>
            <dd className="recap-comparison recap-muted text-sm">
              {data ? (
                <YearChange current={data.current[field]} previous={data.previous[field]} />
              ) : (
                <Skeleton height={14} width={80} />
              )}
              {failed ? <span>順位取得失敗</span> : <Rank value={comparison.data?.ranks[field]} />}
            </dd>
          </div>
        ))}
      </dl>
      {failed && <Retry onRetry={() => comparison.mutate()} />}
    </Card>
  );
};
