import { Button, SegmentedControl } from '@mantine/core';
import { type FC, type ReactNode, useState } from 'react';
import { Card } from '@/components/Card';
import { RankingItem, RankingItemRank, RankingItemValue } from '@/components/rankings';
import { ChannelRankingItem } from '@/components/rankings/channel';
import { StampRankingItem } from '@/components/rankings/stamp';
import { useChannels } from '@/hooks/useChannels';
import { useMessageStamps } from '@/hooks/useMessageStamps';
import { type Recap, useRecapComparison } from '@/hooks/useRecap';
import { formatCount } from './activity';
import { type CommonRecapComponentProps, RankingSkeleton, Retry } from './common';

const TopList: FC<{ label: string; detail?: string; rows: ReactNode[] }> = ({ label, detail, rows }) => {
  const [expanded, setExpanded] = useState(false);
  if (!rows.length) return null;
  return (
    <Card>
      <div className="recap-heading">
        <h3>{label}</h3>
        {detail && <span className="recap-muted text-sm">{detail}</span>}
      </div>
      {expanded ? rows : rows.slice(0, 5)}
      {rows.length > 5 && (
        <Button
          variant="subtle"
          color="gray"
          fullWidth
          size="sm"
          mt="xs"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? '上位5件に戻す' : `上位${rows.length}件を見る`}
        </Button>
      )}
    </Card>
  );
};

const Unknown: FC<{ rank: number; label: string; value: string }> = ({ rank, label, value }) => (
  <RankingItem>
    <RankingItemRank rank={rank} />
    <span className="recap-muted text-sm">{label}</span>
    <RankingItemValue value={value} />
  </RankingItem>
);

export const RecapChannels: FC<{ data: Recap }> = ({ data }) => {
  const { channels, getChannelName } = useChannels();
  const rows = (items: Recap['channels']) =>
    items.map(({ channel, count }, i) =>
      channels && !getChannelName(channel) ? (
        <Unknown key={channel} rank={i + 1} label="不明なチャンネル" value={formatCount(count)} />
      ) : (
        <ChannelRankingItem
          key={channel}
          channelId={channel}
          rank={i + 1}
          value={count}
          rate={count / items[0].count}
        />
      ),
    );
  return (
    <section>
      <div className="recap-heading">
        <h2>チャンネル</h2>
      </div>
      <div className="recap-lists">
        <TopList
          label="よく投稿したチャンネル"
          detail={`全${data.channelCount}チャンネル`}
          rows={rows(data.channels)}
        />
        <TopList label="よくスタンプをつけたチャンネル" rows={rows(data.stampChannels)} />
      </div>
    </section>
  );
};

type Stamp = Recap['givenStamps'][number] & { ratio?: number };
export const RecapStamps: FC<CommonRecapComponentProps & { data: Recap }> = ({ userId, year, data }) => {
  const [mode, setMode] = useState('count');
  const byRatio = mode === 'ratio';
  const comparison = useRecapComparison({ userId, year }, byRatio);
  const { stamps, getStamp } = useMessageStamps();
  const rows = (items: Stamp[]) =>
    items.map(({ stamp, count, ratio }, i) => {
      const value = ratio !== undefined ? `${ratio.toFixed(1)}倍` : `${formatCount(count)}件`;
      return stamps && !getStamp(stamp) ? (
        <Unknown key={stamp} rank={i + 1} label="不明なスタンプ" value={value} />
      ) : (
        <StampRankingItem
          key={stamp}
          rank={i + 1}
          stampId={stamp}
          value={value}
          rate={(ratio ?? count) / (items[0].ratio ?? items[0].count)}
        />
      );
    });
  const ranking = byRatio ? comparison.data : data;
  return (
    <section>
      <div className="recap-heading">
        <h2>スタンプ</h2>
        <SegmentedControl
          aria-label="スタンプの並び順"
          size="xs"
          value={mode}
          onChange={setMode}
          data={[
            { value: 'count', label: '回数順' },
            { value: 'ratio', label: '平均比順' },
          ]}
        />
      </div>
      {byRatio && (
        <p className="recap-muted mb-3 text-sm">
          スタンプごとに、その年につけた人・もらった人の平均件数と比べています。
        </p>
      )}
      {ranking ? (
        <div className="recap-lists">
          <TopList label="つけたスタンプ" detail={`全${data.givenStampCount}種類`} rows={rows(ranking.givenStamps)} />
          <TopList
            label="もらったスタンプ"
            detail={`全${data.receivedStampCount}種類`}
            rows={rows(ranking.receivedStamps)}
          />
        </div>
      ) : comparison.error ? (
        <Retry onRetry={() => comparison.mutate()} />
      ) : (
        <RankingSkeleton length={5} />
      )}
    </section>
  );
};
