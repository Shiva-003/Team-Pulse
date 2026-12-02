import path from 'node:path';
import dotenv from 'dotenv';
import { z } from 'zod';

// local dev: load the shared .env (real env vars win)
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const DEV_INTERNAL_KEY = 'dev-internal-key-change-me-0000';

const url = z.string().url().optional();

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4004),
  LOG_LEVEL: z.string().default('info'),
  DATABASE_URL: z.string().default('postgres://teampulse:teampulse@localhost:5432/teampulse'),
  DB_SCHEMA: z.string().default('event_tracking'),
  JWT_ACCESS_SECRET: z.string().min(16, 'JWT_ACCESS_SECRET must be at least 16 characters'),
  RATE_LIMIT_PER_MIN: z.coerce.number().int().positive().default(300), // per user (or IP), per minute
  JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  JWT_REFRESH_TTL_DAYS: z.coerce.number().int().positive().default(7),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  INTERNAL_API_KEY: z.string().min(16).default(DEV_INTERNAL_KEY),
  HABIT_SERVICE_URL: url,
  CHALLENGE_SERVICE_URL: url,
  INSIGHT_SERVICE_URL: url,
  RECOMMENDATION_SERVICE_URL: url,
  NOTIFICATION_SERVICE_URL: url,
  EVENT_TRANSPORT: z.enum(['http', 'eventbridge']).default('http'),
  EVENT_BUS_NAME: z.string().default('teampulse-events'),
  DYNAMODB_ENDPOINT: url,
  DYNAMODB_TABLE: z.string().default('teampulse_insights'),
  AWS_REGION: z.string().default('ap-south-1'),
});

export type Config = z.infer<typeof schema>;

export const config: Config = schema.parse(process.env);
export const SERVICE_NAME = 'event-tracking-service';

if (config.NODE_ENV === 'production' && config.INTERNAL_API_KEY === DEV_INTERNAL_KEY) {
  throw new Error('INTERNAL_API_KEY must be set in production');
}
