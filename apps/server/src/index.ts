import { zValidator } from '@hono/zod-validator';
import {
  ApiQueryMetricsQuerySchema,
  getApiQueryMetrics,
  MessageContentsQuerySchema,
  MessagesQuerySchema,
  RecapQuerySchema,
  recordApiQueryMetric,
  StampsMeanUsageQuerySchema,
  StampsQuerySchema,
} from '@traq-ing/database';
import { type Context, Hono } from 'hono';
import { getCookie } from 'hono/cookie';
import { createMiddleware } from 'hono/factory';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import { getCaches } from '@/cache';
import { extractWords } from '@/extractor';
import { getFileMeta, proxyFile, proxyThumbnail } from '@/files';
import {
  forgotCaches,
  getChannelMessageRankingCached,
  getChannelStampsRankingCached,
  getChannelSubscribers,
  getChannels,
  getGaveMessageStampsRankingCached,
  getMe,
  getMessage,
  getMessageContentsCached,
  getMessageStamps,
  getMessagesCached,
  getMessagesRankingCached,
  getMessagesTimelineCached,
  getPersonalRecap,
  getRecapComparison,
  getRecapHighlightsCached,
  getReceivedMessageStampsRankingCached,
  getStampRankingCached,
  getStampsCached,
  getStampsMeanUsageCached,
  getSubscriptionRankingCached,
  getSubscriptions,
  getTagRankingCached,
  getUserGroupRankingCached,
  getUserGroups,
  getUsers,
  setSubscriptionLevel,
} from '@/gateway';
import { getOpenGraph } from '@/ogp';
import { tokenKey, traqAuthRoutes } from './auth';

const secretKey = process.env.SECRET_KEY;
if (secretKey === undefined) {
  throw new Error('SECRET_KEY is required');
}

const app = new Hono<{
  Variables: { token: string };
}>();

const cacheMiddleware = createMiddleware(async (c, next) => {
  c.header('Cache-Control', 'private, max-age=60, stale-while-revalidate=86400');
  await next();
});

// traQのAPIのパスに埋め込むため、UUID以外は受け付けない。
const fileIdValidator = zValidator('param', z.object({ id: z.guid() }));

const normalizeQuery = (url: string) => {
  const params = [...new URL(url).searchParams.entries()].sort(([aKey, aValue], [bKey, bValue]) => {
    if (aKey === bKey) return aValue.localeCompare(bValue);
    return aKey.localeCompare(bKey);
  });
  return new URLSearchParams(params).toString();
};

const databaseQueryMetricPaths = new Set([
  '/recap',
  '/recap/comparison',
  '/recap/highlights',
  '/messages',
  '/message-contents',
  '/channel-messages-ranking',
  '/messages-ranking',
  '/messages-timeline',
  '/stamp-ranking',
  '/channel-stamps-ranking',
  '/gave-stamps-ranking',
  '/received-stamps-ranking',
  '/group-ranking',
  '/tag-ranking',
  '/subscription-ranking',
  '/stamps',
  '/stamps-mean-usage',
]);

const apiQueryMetricsMiddleware = createMiddleware(async (c, next) => {
  const start = performance.now();
  let failed = false;
  try {
    await next();
  } catch (err) {
    failed = true;
    throw err;
  } finally {
    const path = c.req.path;
    if (databaseQueryMetricPaths.has(path)) {
      const method = c.req.method;
      const query = normalizeQuery(c.req.url);
      const durationMs = performance.now() - start;
      const status = failed ? 500 : c.res.status;
      const measuredAt = new Date();

      recordApiQueryMetric({ method, path, query, durationMs, status, measuredAt }).catch((err) => {
        console.error('Failed to record API query metric', err);
      });
    }
  }
});

const getToken = (c: Context): string | null => {
  const cookieToken = getCookie(c, tokenKey);
  if (typeof cookieToken === 'string') {
    return cookieToken;
  }

  const bearerToken = c.req.header('Authorization');
  if (typeof bearerToken === 'string' && bearerToken.startsWith('Bearer ')) {
    return bearerToken.slice(7);
  }

  return null;
};

const routes = app
  .use(async (c, next) => {
    if (c.req.path.startsWith('/auth')) return await next();

    const token = getToken(c);
    if (token === null) {
      throw new HTTPException(401, { message: 'Unauthorized' });
    }
    await getMe(token);

    c.set('token', token);
    return await next();
  })
  .route('/auth', traqAuthRoutes())
  .use(apiQueryMetricsMiddleware)
  .get('/me', async (c) => {
    const data = await getMe(c.get('token'));
    return c.json(data, 200);
  })
  .get('/subscriptions', async (c) => {
    const token = c.get('token');
    const data = await getSubscriptions(token);
    return c.json(data, 200);
  })
  .put('/subscriptions/:id', zValidator('json', z.object({ level: z.int() })), async (c) => {
    const token = c.get('token');
    const channelId = c.req.param('id');
    const level = c.req.valid('json').level;
    await setSubscriptionLevel(token, channelId, level);
    return c.body(null, 200);
  })
  .get('/recap', zValidator('query', RecapQuerySchema), cacheMiddleware, async (c) =>
    c.json(await getPersonalRecap(c.req.valid('query')), 200),
  )
  .get('/recap/comparison', zValidator('query', RecapQuerySchema), cacheMiddleware, async (c) =>
    c.json(await getRecapComparison(c.req.valid('query')), 200),
  )
  .get(
    '/recap/highlights',
    zValidator('query', RecapQuerySchema.extend({ stampId: z.guid() })),
    cacheMiddleware,
    async (c) => c.json(await getRecapHighlightsCached(c.req.valid('query')), 200),
  )
  .get('/messages', zValidator('query', MessagesQuerySchema), cacheMiddleware, async (c) =>
    c.json(await getMessagesCached(c.req.valid('query')), 200),
  )
  .get(
    '/message-contents',
    zValidator('query', MessageContentsQuerySchema.omit({ offset: true })),
    cacheMiddleware,
    async (c) => {
      const { limit, ...query } = c.req.valid('query');
      const contents = await getMessageContentsCached(query);
      const words = [];
      for (const content of contents) {
        words.push(...(await extractWords(content.content)));
      }
      const wordCountMap = new Map<string, number>();
      for (const word of words) {
        wordCountMap.set(word, (wordCountMap.get(word) ?? 0) + 1);
      }
      const wordCount = [...wordCountMap.entries()].sort((a, b) => b[1] - a[1]);
      return c.json(wordCount.slice(0, limit), 200);
    },
  )
  .get('/channel-messages-ranking', cacheMiddleware, async (c) => c.json(await getChannelMessageRankingCached(), 200))
  .get('/messages-ranking', cacheMiddleware, async (c) => c.json(await getMessagesRankingCached(), 200))
  .get('/messages-timeline', cacheMiddleware, async (c) => c.json(await getMessagesTimelineCached(), 200))
  .get('/stamp-ranking', cacheMiddleware, async (c) => c.json(await getStampRankingCached(), 200))
  .get('/channel-stamps-ranking', cacheMiddleware, async (c) => c.json(await getChannelStampsRankingCached(), 200))
  .get('/gave-stamps-ranking', cacheMiddleware, async (c) => c.json(await getGaveMessageStampsRankingCached(), 200))
  .get('/received-stamps-ranking', cacheMiddleware, async (c) =>
    c.json(await getReceivedMessageStampsRankingCached(), 200),
  )
  .get(
    '/group-ranking',
    zValidator('query', z.object({ groupBy: z.enum(['user', 'group']) })),
    cacheMiddleware,
    async (c) => c.json(await getUserGroupRankingCached(c.req.valid('query').groupBy), 200),
  )
  .get(
    '/tag-ranking',
    zValidator('query', z.object({ groupBy: z.enum(['user', 'tag']) })),
    cacheMiddleware,
    async (c) => c.json(await getTagRankingCached(c.req.valid('query').groupBy), 200),
  )
  .get(
    '/subscription-ranking',
    zValidator('query', z.object({ groupBy: z.enum(['user', 'channel']) })),
    cacheMiddleware,
    async (c) => c.json(await getSubscriptionRankingCached(c.req.valid('query').groupBy), 200),
  )
  .get('/messages/:id', cacheMiddleware, async (c) => c.json(await getMessage(c.req.param('id')), 200))
  .get('/stamps', zValidator('query', StampsQuerySchema), async (c) =>
    c.json(await getStampsCached(c.req.valid('query')), 200),
  )
  .get('/stamps-mean-usage', zValidator('query', StampsMeanUsageQuerySchema), async (c) =>
    c.json(await getStampsMeanUsageCached(c.req.valid('query')), 200),
  )
  .get('/users', cacheMiddleware, async (c) => c.json(await getUsers(), 200))
  .get('/groups', cacheMiddleware, async (c) => c.json(await getUserGroups(), 200))
  .get('/channels', cacheMiddleware, async (c) => c.json(await getChannels(), 200))
  .get('/channels/:id/subscribers', cacheMiddleware, async (c) =>
    c.json(await getChannelSubscribers(c.req.param('id')), 200),
  )
  .get('/message-stamps', cacheMiddleware, async (c) => c.json(await getMessageStamps(), 200))
  .get('/og', zValidator('query', z.object({ url: z.url({ protocol: /^https?$/ }) })), cacheMiddleware, async (c) =>
    c.json(await getOpenGraph(c.req.valid('query').url, c.get('token')), 200),
  )
  .get('/files/:id/meta', fileIdValidator, async (c) => {
    const meta = await getFileMeta(c.req.valid('param').id);
    // アップロード後に変わらないため、本体と同じく長期間キャッシュする。
    if (meta) c.header('Cache-Control', 'private, max-age=31536000');
    return c.json(meta, 200);
  })
  .get('/admin/query-metrics', zValidator('query', ApiQueryMetricsQuerySchema), async (c) => {
    return c.json(await getApiQueryMetrics(c.req.valid('query'), [...databaseQueryMetricPaths]), 200);
  })
  .onError((err) => {
    if (err instanceof HTTPException) return err.getResponse();
    console.error(err);
    throw new HTTPException(500, { message: 'Internal Server Error' });
  })
  .get('/caches', async (c) => {
    if (c.req.header('x-secret-key') !== secretKey) {
      throw new HTTPException(401, { message: 'Unauthorized' });
    }

    return c.json(getCaches(), 200);
  })
  .delete('/caches', async (c) => {
    if (c.req.header('x-secret-key') !== secretKey) {
      throw new HTTPException(401, { message: 'Unauthorized' });
    }
    forgotCaches();
    console.log('Caches cleared');
    return c.body(null, 204);
  })
  .on('GET', '/files/:id', fileIdValidator, (c) => proxyFile(c.req.valid('param').id, c.req.raw))
  .on(
    'GET',
    '/files/:id/thumbnail',
    fileIdValidator,
    zValidator('query', z.object({ type: z.enum(['image', 'waveform']).default('image') })),
    (c) => proxyThumbnail(c.req.valid('param').id, c.req.valid('query').type, c.req.raw),
  );

export default {
  port: 8080,
  fetch: app.fetch,
};

export type AppType = typeof routes;
