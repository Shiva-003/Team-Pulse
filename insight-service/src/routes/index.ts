import type { Express } from 'express';
import { insightRouter, internalRouter } from './insight.routes';

export function registerRoutes(app: Express): void {
  app.use('/api/insights', insightRouter);
  app.use('/internal', internalRouter);
}
