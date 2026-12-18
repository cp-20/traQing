import type { StampsQuery } from '@traq-ing/database';
import type { FC } from 'react';
import { useMemo } from 'react';
import { getTimelineQuery } from '@/components/timelines/common';
import { TimelineView } from '@/components/timelines/top-timeline';
import { type DateRange, dateRangeToQuery } from '@/composables/useDateRangePicker';
import { useMessageStamps } from '@/hooks/useMessageStamps';
import { useStamps, useStampsByMultipleQueries } from '@/hooks/useStamps';
import { cumulativeSeries } from '@/lib/timeline';

type TopStampsTimelineProps = {
  range?: DateRange;
  channelId?: string;
  gaveUserId?: string;
  receivedUserId?: string;
  limit?: number;
};

export const TopStampsTimeline: FC<TopStampsTimelineProps> = ({
  range,
  channelId,
  gaveUserId,
  receivedUserId,
  limit,
}) => {
  const { getStamp } = useMessageStamps();
  const timelineQuery = useMemo(() => getTimelineQuery(range), [range]);
  const groupBy = timelineQuery.groupBy;
  const query = useMemo(
    () =>
      ({
        channelId,
        userId: gaveUserId,
        messageUserId: receivedUserId,
        groupBy: 'stamp',
        orderBy: 'count',
        order: 'desc',
        limit: limit ?? 20,
        ...(range && dateRangeToQuery(range)),
      }) satisfies StampsQuery,
    [range, channelId, gaveUserId, receivedUserId, limit],
  );
  const { stamps: ranking, loading } = useStamps(query);
  const topStamps = useMemo(() => ranking.slice(0, 10).map((s) => s.stamp), [ranking]);
  const queries = useMemo(
    () =>
      topStamps.map(
        (s) =>
          ({
            ...timelineQuery,
            stampId: s,
            ...(range && dateRangeToQuery(range)),
          }) satisfies StampsQuery,
      ),
    [topStamps, range, timelineQuery],
  );
  const { stamps } = useStampsByMultipleQueries(loading ? [] : queries);
  const { labels, values } = useMemo(() => cumulativeSeries(stamps, (row) => row[groupBy]), [stamps, groupBy]);
  const datasets = useMemo(
    () =>
      values.map((data, i) => {
        const id = topStamps[i];
        const stamp = getStamp(id);
        return { label: stamp ? `:${stamp.name}:` : 'unknown', data };
      }),
    [values, topStamps, getStamp],
  );

  return <TimelineView labels={labels} datasets={datasets} />;
};
