import { Router } from 'express';
import { complete, list } from '../controllers/activity.controller';
import { getStreak, listStreaks } from '../controllers/streak.controller';
import { authenticate } from '../middleware/authentication.middleware';
import { asyncHandler as h } from '../utils/asyncHandler';

export const eventRouter = Router();
eventRouter.use(authenticate);
eventRouter.post('/activity', h(complete));
eventRouter.get('/activity', h(list));

export const streakRouter = Router();
streakRouter.use(authenticate);
streakRouter.get('/', h(listStreaks));
streakRouter.get('/:habitId', h(getStreak));
