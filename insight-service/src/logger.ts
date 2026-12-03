import pino from 'pino';
import { config, SERVICE_NAME } from './config';

// JSON logs on stdout (CloudWatch picks them up)
export const logger = pino({
  level: config.LOG_LEVEL,
  base: { service: SERVICE_NAME },
  timestamp: pino.stdTimeFunctions.isoTime,
  redact: ['req.headers.authorization', 'req.headers.cookie', 'password', 'passwordHash'],
});
