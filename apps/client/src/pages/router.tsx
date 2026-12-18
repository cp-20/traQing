import type { ComponentType } from 'react';
import { createBrowserRouter, Outlet, RouterProvider } from 'react-router';
import { preload } from 'swr';
import { AppLayout } from '@/components/AppLayout';
import { PageLoader } from '@/components/PageLoader';
import { groupRankingQuery, tagRankingQuery } from '@/hooks/useServerData';
import { queryMetricsLoader } from '@/pages/admin/queryMetrics';
import { NotFoundPage } from '@/pages/not-found';
import { UserGuard } from '@/pages/users/UserGuard';
import { YourRecapPage } from '@/pages/your-recap';

const lazyPage =
  <K extends string>(name: K, load: () => Promise<Record<K, ComponentType>>, prefetch?: () => Promise<unknown>) =>
  async () => {
    // 画面のJSと同時に取得する。失敗した場合も同じPromiseをSWR側で処理する。
    prefetch?.().catch(() => undefined);
    return { Component: (await load())[name] };
  };

const router = createBrowserRouter([
  {
    element: (
      <AppLayout>
        <Outlet />
      </AppLayout>
    ),
    hydrateFallbackElement: (
      <AppLayout>
        <PageLoader />
      </AppLayout>
    ),
    children: [
      { index: true, lazy: lazyPage('Dashboard', () => import('@/pages/dashboard')) },
      { path: '/your-recap/:year', Component: YourRecapPage },
      { path: '/users', lazy: lazyPage('UserOverviewPage', () => import('@/pages/users/UserOverviewPage')) },
      {
        path: '/users',
        Component: UserGuard,
        children: [
          { path: ':username', lazy: lazyPage('UserDetailPage', () => import('@/pages/users/UserDetailPage')) },
          {
            path: ':username/recap/:year',
            lazy: lazyPage('YearlyRecapPage', () => import('@/pages/users/YearlyRecap')),
          },
        ],
      },
      {
        path: '/channels',
        lazy: lazyPage('ChannelOverviewPage', () => import('@/pages/channels/ChannelOverviewPage')),
      },
      { path: '/channels/*', lazy: lazyPage('ChannelDetailPage', () => import('@/pages/channels/ChannelDetailPage')) },
      { path: '/stamps', lazy: lazyPage('StampOverviewPage', () => import('@/pages/stamps/StampOverViewPage')) },
      { path: '/stamps/:stampName', lazy: lazyPage('StampDetailPage', () => import('@/pages/stamps/StampDetailPage')) },
      {
        path: '/messages',
        lazy: lazyPage('MessageOverviewPage', () => import('@/pages/messages/MessageOverviewPage')),
      },
      {
        path: '/groups',
        lazy: lazyPage(
          'GroupOverviewPage',
          () => import('@/pages/groups/GroupOverviewPage'),
          () => preload(...groupRankingQuery('group')),
        ),
      },
      { path: '/groups/:groupName', lazy: lazyPage('GroupDetailPage', () => import('@/pages/groups/GroupDetailPage')) },
      {
        path: '/tags',
        lazy: lazyPage(
          'TagOverviewPage',
          () => import('@/pages/tags/TagOverviewPage'),
          () => preload(...tagRankingQuery('tag')),
        ),
      },
      {
        path: '/subscriptions',
        lazy: lazyPage('SubscriptionSettingsPage', () => import('@/pages/subscriptions/SubscriptionSettingsPage')),
      },
      { path: '/playground', lazy: lazyPage('PlaygroundPage', () => import('@/pages/playground/PlaygroundPage')) },
      {
        path: '/admin/query-metrics',
        loader: queryMetricsLoader,
        lazy: lazyPage('QueryMetricsPage', () => import('@/pages/admin/QueryMetricsPage')),
      },
      { path: '*', Component: NotFoundPage },
    ],
  },
]);

export const AppRouter = () => <RouterProvider router={router} />;
