import type { Express } from 'express';
import { internalRouter, notificationRouter } from './notification.routes';

export function registerRoutes(app: Express): void {
  app.use('/api/notifications', notificationRouter);
  app.use('/internal', internalRouter);
}
