import { Router } from 'express';
import { login, logout, me, refresh } from '../controllers/auth.controller';
import { updateProfile } from '../controllers/profile.controller';
import { createUser, getUser, listUsers, updateUser } from '../controllers/user.controller';
import { addMember, createTeam, listCandidates, listMembers, listTeams, removeMember, updateTeam } from '../controllers/team.controller';
import { authenticate } from '../middleware/authentication.middleware';
import { authorize } from '../middleware/authorize.middleware';
import { authLimiter } from '../middleware/rateLimit.middleware';
import { asyncHandler as h } from '../utils/asyncHandler';

export const authRouter = Router();
const credentialLimiter = authLimiter();
authRouter.post('/login', credentialLimiter, h(login));
authRouter.post('/refresh', credentialLimiter, h(refresh));
authRouter.post('/logout', h(logout));
authRouter.get('/me', authenticate, h(me));
authRouter.patch('/profile', authenticate, h(updateProfile));

export const userRouter = Router();
userRouter.use(authenticate, authorize('admin'));
userRouter.get('/', h(listUsers));
userRouter.post('/', h(createUser));
userRouter.get('/:id', h(getUser));
userRouter.patch('/:id', h(updateUser));

export const teamRouter = Router();
teamRouter.use(authenticate);
teamRouter.get('/', h(listTeams));
teamRouter.post('/', authorize('admin'), h(createTeam));
teamRouter.patch('/:id', authorize('admin'), h(updateTeam));
teamRouter.get('/:id/members', h(listMembers));
teamRouter.post('/:id/members', authorize('manager', 'admin'), h(addMember));
teamRouter.get('/:id/candidates', authorize('manager', 'admin'), h(listCandidates));
teamRouter.delete('/:id/members/:userId', authorize('manager', 'admin'), h(removeMember));
