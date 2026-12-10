import 'reflect-metadata';
import { createStructuredLogger } from '@philpzo/observability';
import { createConfiguredApp } from './app.factory';
import { loadApiEnv } from './common/env';

const logger = createStructuredLogger('philpzo-api');

async function bootstrap(): Promise<void> {
  const env = loadApiEnv();
  const { app } = await createConfiguredApp();
  await app.listen(env.API_PORT);
  logger.info(`PHILPZO API listening on port ${env.API_PORT}`);
}

bootstrap().catch((err) => {
  logger.error('Failed to bootstrap API', {
    error: err instanceof Error ? err.message : String(err),
  });
  process.exit(1);
});
