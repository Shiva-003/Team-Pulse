import type { Express } from 'express';
import { eventRouter, streakRouter } from './event.routes';

export function registerRoutes(app: Express): void {
  app.use('/api/events', eventRouter);
  app.use('/api/streaks', streakRouter);
}
