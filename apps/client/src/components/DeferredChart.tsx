import { Skeleton } from '@mantine/core';
import { type FC, lazy, memo } from 'react';
import { NearViewport } from './NearViewport';

// 狭い画面ではグラフがランキングの下に移る。近づくまでChart.jsと系列別の集計を読み込まない。
const lazyChart = <Props extends object>(load: () => Promise<FC<Props>>) => {
  const Chart = lazy(async () => ({ default: await load() }));
  return memo((props: Props) => (
    <NearViewport fallback={<Skeleton h={300} />}>
      <Chart {...props} />
    </NearViewport>
  ));
};

export const TopUserMessagesTimeline = lazyChart(
  async () => (await import('./timelines/TopMessagesTimeline')).TopUserMessagesTimeline,
);
export const TopChannelMessagesTimeline = lazyChart(
  async () => (await import('./timelines/TopMessagesTimeline')).TopChannelMessagesTimeline,
);
export const TopStampsTimeline = lazyChart(
  async () => (await import('./timelines/TopStampsTimeline')).TopStampsTimeline,
);
export const UserActionHours = lazyChart(async () => (await import('./hours/UserActionHours')).UserActionHours);
export const UserActionTimeline = lazyChart(
  async () => (await import('./timelines/UserActionTimeline')).UserActionTimeline,
);
export const ChannelActionHours = lazyChart(
  async () => (await import('./hours/ChannelActionHours')).ChannelActionHours,
);
export const ChannelActionTimeline = lazyChart(
  async () => (await import('./timelines/ChannelActionTimeline')).ChannelActionTimeline,
);
export const StampHours = lazyChart(async () => (await import('./hours/StampHours')).StampHours);
export const StampTimeline = lazyChart(async () => (await import('./timelines/StampTimeline')).StampTimeline);
