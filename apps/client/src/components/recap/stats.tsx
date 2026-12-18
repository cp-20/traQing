import { SegmentedControl, Skeleton } from '@mantine/core';
import {
  IconArrowDownRight,
  IconArrowUpRight,
  IconHeart,
  IconMessage,
  IconMoodPlus,
  IconTextSize,
} from '@tabler/icons-react';
import { type FC, useState } from 'react';
import { Card } from '@/components/Card';
import { RankingIcon } from '@/components/RankingIcon';
import { type Recap, useRecapComparison } from '@/hooks/useRecap';
import { formatCount, yearInJapan } from './activity';
import { type CommonRecapComponentProps, Retry } from './common';

const metrics = [
  { field: 'messages', label: '投稿数', unit: '件', Icon: IconMessage },
  { field: 'characters', label: '投稿した文字数', unit: '文字', Icon: IconTextSize },
  { field: 'given', label: 'つけたリアクション', unit: '件', Icon: IconMoodPlus },
  { field: 'received', label: 'もらったリアクション', unit: '件', Icon: IconHeart },
] as const;

const Previous: FC<{ year: number; current: number; previous: number; unit: string }> = ({
  year,
  current,
  previous,
  unit,
}) => {
  const diff = current - previous;
  if (year >= yearInJapan() || !previous) {
    return (
      <span>
        {year - 1}年通年 {formatCount(previous)}
        {unit}
      </span>
    );
  }
  if (diff === 0) return <span>前年と同じ</span>;
  const Arrow = diff > 0 ? IconArrowUpRight : IconArrowDownRight;
  return (
    <span className="inline-flex items-center gap-1">
      <Arrow size={16} aria-hidden className="hidden sm:block" />
      前年差 {diff > 0 ? '+' : '−'}
      {formatCount(Math.abs(diff))}
      {unit}
    </span>
  );
};

const Rank: FC<{ value: number | null | undefined }> = ({ value }) => {
  if (value === undefined) return <Skeleton height={16} width={72} />;
  if (value === null) return <span>順位なし</span>;
  return (
    <span className="inline-flex items-center gap-1">
      {value <= 3 && <RankingIcon rank={value} size={16} />}
      全体{formatCount(value)}位
    </span>
  );
};

export const RecapStats: FC<CommonRecapComponentProps & { data: Recap }> = ({ data, userId, year }) => {
  const [mode, setMode] = useState('previous');
  const comparison = useRecapComparison({ userId, year }, mode === 'rank');
  return (
    <Card>
      <div className="recap-heading">
        <h2>年間の記録</h2>
        <SegmentedControl
          aria-label="年間の記録の比較対象"
          size="xs"
          value={mode}
          onChange={setMode}
          data={[
            { value: 'previous', label: '前年と比較' },
            { value: 'rank', label: '全体順位' },
          ]}
        />
      </div>
      <dl className="recap-metrics">
        {metrics.map(({ field, label, unit, Icon }) => (
          <div key={field} className="min-w-0">
            <dt className="flex items-center gap-1.5 text-sm font-medium">
              <Icon size={18} className="recap-accent shrink-0" aria-hidden />
              {label}
            </dt>
            <dd className="recap-total">
              <strong>{formatCount(data.current[field])}</strong>
              <span className="text-sm">{unit}</span>
            </dd>
            <dd className="recap-muted text-sm">
              {mode === 'previous' ? (
                <Previous year={year} current={data.current[field]} previous={data.previous[field]} unit={unit} />
              ) : comparison.error ? null : (
                <Rank value={comparison.data?.ranks[field]} />
              )}
            </dd>
          </div>
        ))}
      </dl>
      {comparison.error && <Retry onRetry={() => comparison.mutate()} />}
    </Card>
  );
};
