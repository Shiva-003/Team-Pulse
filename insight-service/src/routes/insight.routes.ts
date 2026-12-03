import { Router } from 'express';
import { mySummary, teamSummary } from '../controllers/analytics.controller';
import { dashboard } from '../controllers/dashboard.controller';
import { receiveEvent } from '../controllers/internal.controller';
import { authenticate } from '../middleware/authentication.middleware';
import { requireInternalKey } from '../middleware/internal.middleware';
import { asyncHandler as h } from '../utils/asyncHandler';

export const insightRouter = Router();
insightRouter.use(authenticate);
insightRouter.get('/dashboard', h(dashboard));
insightRouter.get('/me/summary', h(mySummary));
insightRouter.get('/teams/:teamId/summary', h(teamSummary));

export const internalRouter = Router();
internalRouter.post('/events', requireInternalKey, h(receiveEvent));
