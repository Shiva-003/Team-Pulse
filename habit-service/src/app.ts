import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { config } from './config';
import { createLimiter } from './middleware/rateLimit.middleware';
import { requestContext } from './middleware/requestContext.middleware';
import { healthRouter } from './routes/health.routes';
import { registerRoutes } from './routes';
import { globalErrorHandler, notFoundHandler } from './utils/globalErrorHandler';

export function createApp(): Express {
  const app = express();
  app.disable('x-powered-by');
  // 1 = ALB only, 2 = CloudFront then ALB. Needed for the real client IP in rate limiting.
  app.set('trust proxy', Number(process.env.TRUST_PROXY_HOPS ?? 1));

  app.use(requestContext);
  app.use(helmet());
  app.use(cors({ origin: config.CORS_ORIGIN, credentials: true }));
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  app.use(healthRouter); // no rate limit, the load balancer calls this
  app.use(createLimiter());
  registerRoutes(app);

  app.use(notFoundHandler);
  app.use(globalErrorHandler);
  return app;
}
