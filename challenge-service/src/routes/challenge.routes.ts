import { Router } from 'express';
import {
  addBadgeRule,
  checkIn,
  createChallenge,
  deleteChallenge,
  getChallenge,
  join,
  leaderboard,
  leave,
  listChallenges,
  updateChallenge,
} from '../controllers/challenge.controller';
import { receiveEvent, runReminders } from '../controllers/internal.controller';
import { authenticate } from '../middleware/authentication.middleware';
import { authorize } from '../middleware/authorize.middleware';
import { requireInternalKey } from '../middleware/internal.middleware';
import { asyncHandler as h } from '../utils/asyncHandler';

export const challengeRouter = Router();
challengeRouter.use(authenticate);
challengeRouter.get('/', h(listChallenges));
challengeRouter.post('/', authorize('manager', 'admin'), h(createChallenge));
challengeRouter.get('/:id', h(getChallenge));
challengeRouter.patch('/:id', authorize('manager', 'admin'), h(updateChallenge));
challengeRouter.delete('/:id', authorize('manager', 'admin'), h(deleteChallenge));
challengeRouter.post('/:id/badge-rules', authorize('manager', 'admin'), h(addBadgeRule));
challengeRouter.post('/:id/join', h(join));
challengeRouter.delete('/:id/join', h(leave));
challengeRouter.post('/:id/check-in', h(checkIn));
challengeRouter.get('/:id/leaderboard', h(leaderboard));

export const internalRouter = Router();
internalRouter.post('/events', requireInternalKey, h(receiveEvent));
internalRouter.post('/reminders/run', requireInternalKey, h(runReminders));
