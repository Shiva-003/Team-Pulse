import type { Express } from 'express';
import { authRouter, teamRouter, userRouter } from './auth.routes';

export function registerRoutes(app: Express): void {
  app.use('/api/auth', authRouter);
  app.use('/api/users', userRouter);
  app.use('/api/teams', teamRouter);
}
