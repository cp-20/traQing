export type DatabaseLogger = {
  info: (message: string) => void;
};

export type DatabaseLoggerOptions = {
  logger?: DatabaseLogger;
};

export const noopLogger: DatabaseLogger = {
  info: () => {},
};

export const getLogger = (options: DatabaseLoggerOptions = {}) => options.logger ?? noopLogger;

export const createPrefixedLogger = (prefix: string, write: (message: string) => void): DatabaseLogger => ({
  info: (message) => write(`[${prefix}] ${message}`),
});

export const getPerformanceTimestamp = () => performance.now();

export const formatDuration = (startedAt: number) => `${((performance.now() - startedAt) / 1000).toFixed(1)}s`;

export const runLoggedStep = async <T>(logger: DatabaseLogger, label: string, step: () => Promise<T>) => {
  const startedAt = getPerformanceTimestamp();
  logger.info(`${label}...`);
  try {
    const result = await step();
    logger.info(`${label} done (${formatDuration(startedAt)})`);
    return result;
  } catch (error) {
    logger.info(`${label} failed (${formatDuration(startedAt)})`);
    throw error;
  }
};
