import { Router } from 'express';
import { receiveEvent } from '../controllers/internal.controller';
import { accept, dismiss, list } from '../controllers/recommendation.controller';
import { authenticate } from '../middleware/authentication.middleware';
import { requireInternalKey } from '../middleware/internal.middleware';
import { asyncHandler as h } from '../utils/asyncHandler';

export const recommendationRouter = Router();
recommendationRouter.use(authenticate);
recommendationRouter.get('/', h(list));
recommendationRouter.post('/:habitId/accept', h(accept));
recommendationRouter.post('/:habitId/dismiss', h(dismiss));

export const internalRouter = Router();
internalRouter.post('/events', requireInternalKey, h(receiveEvent));
