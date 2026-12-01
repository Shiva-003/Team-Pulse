import type { Express } from 'express';
import { goalRouter, habitRouter } from './habit.routes';

export function registerRoutes(app: Express): void {
  app.use('/api/habits', habitRouter);
  app.use('/api/goals', goalRouter);
}
