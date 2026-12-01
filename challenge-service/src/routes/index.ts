import type { Express } from 'express';
import { challengeRouter, internalRouter } from './challenge.routes';

export function registerRoutes(app: Express): void {
  app.use('/api/challenges', challengeRouter);
  app.use('/internal', internalRouter);
}
