import { useCallback } from 'react';
import { client } from '@/features/api';
import { useSubscriptionsData } from '@/hooks/useServerData';
import { weakMemoize } from '@/utils/weakMemoize';

type Subscription = {
  channelId: string;
  level: number;
};

const emptySubscriptionsMap = new Map<string, number>();
const getSubscriptionsMap = weakMemoize(
  (subscriptions: Subscription[]) => new Map(subscriptions.map((s) => [s.channelId, s.level])),
);

export const useSubscriptions = () => {
  const { data: subscriptions, mutate } = useSubscriptionsData();
  const subscriptionsMap = subscriptions ? getSubscriptionsMap(subscriptions) : emptySubscriptionsMap;

  const getSubscriptionLevel = useCallback(
    (channelId: string) => {
      return subscriptionsMap.get(channelId) ?? 0;
    },
    [subscriptionsMap],
  );

  const setSubscriptionLevel = useCallback(
    async (channelId: string, level: 0 | 1 | 2) => {
      if (!subscriptions) return;
      const newSubscriptions = subscriptions.map((s) => (s.channelId === channelId ? { ...s, level } : s));
      await mutate(
        (async () => {
          const res = await client.subscriptions[':id'].$put({
            param: { id: channelId },
            json: { level },
          });
          if (!res.ok) throw new Error('Failed to update subscription');
          return newSubscriptions;
        })(),
        { optimisticData: newSubscriptions },
      );
    },
    [mutate, subscriptions],
  );

  return {
    subscriptions,
    getSubscriptionLevel,
    setSubscriptionLevel,
  };
};
