import { createApp } from './app';
import { config, SERVICE_NAME } from './config';
import { closePool } from './db/pool';
import { logger } from './logger';
import { ensureLocalTable } from './store/dynamo.store';

async function main() {
  // local only: create the DynamoDB table if it is missing
  await ensureLocalTable().catch((err) => logger.warn({ err }, 'Could not ensure the local DynamoDB table (is DynamoDB Local running?)'));

  const app = createApp();
  const server = app.listen(config.PORT, () => {
    logger.info({ port: config.PORT, env: config.NODE_ENV }, `${SERVICE_NAME} listening`);
  });

  async function shutdown(signal: string) {
    logger.info({ signal }, 'Shutting down');
    server.close(async () => {
      await closePool().catch(() => undefined);
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  }

  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}

void main();
