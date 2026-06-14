import { closeDatabase, createPrefixedLogger } from '@traq-ing/database';
import { updateStatistics } from '..';

const baseUrl = process.env.SERVER_URL;
if (!baseUrl) throw new Error('SERVER_URL is not set');
const secret = process.env.SECRET_KEY;
if (!secret) throw new Error('SECRET_KEY is not set');

const logger = createPrefixedLogger('update-statistics', console.log);

try {
  await updateStatistics({ logger });
} finally {
  await closeDatabase();
}
await fetch(`${baseUrl}/caches`, { method: 'DELETE', headers: { 'X-Secret-Key': secret } });
