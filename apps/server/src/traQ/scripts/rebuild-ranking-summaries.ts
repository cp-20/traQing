import { closeDatabase, createPrefixedLogger, rebuildRankingSummaries } from '@traq-ing/database';

const logger = createPrefixedLogger('rebuild-ranking-summaries', console.log);

try {
  await rebuildRankingSummaries({ logger });
} finally {
  await closeDatabase();
}
