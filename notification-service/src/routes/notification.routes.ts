import { Router } from 'express';
import { receiveEvent } from '../controllers/internal.controller';
import { list, markAllRead, markRead, unreadCount } from '../controllers/notification.controller';
import { authenticate } from '../middleware/authentication.middleware';
import { requireInternalKey } from '../middleware/internal.middleware';
import { asyncHandler as h } from '../utils/asyncHandler';

export const notificationRouter = Router();
notificationRouter.use(authenticate);
notificationRouter.get('/', h(list));
notificationRouter.get('/unread-count', h(unreadCount));
notificationRouter.post('/read-all', h(markAllRead));
notificationRouter.post('/:id/read', h(markRead));

export const internalRouter = Router();
internalRouter.post('/events', requireInternalKey, h(receiveEvent));
