import type { Express } from 'express';
import { internalRouter, recommendationRouter } from './recommendation.routes';

export function registerRoutes(app: Express): void {
  app.use('/api/recommendations', recommendationRouter);
  app.use('/internal', internalRouter);
}
