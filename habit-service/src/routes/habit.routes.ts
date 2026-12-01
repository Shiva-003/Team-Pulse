import { Router } from 'express';
import { createGoal, deleteGoal, getGoal, listGoals, updateGoal } from '../controllers/goal.controller';
import { createHabit, deleteHabit, getHabit, listHabits, updateHabit } from '../controllers/habit.controller';
import { authenticate } from '../middleware/authentication.middleware';
import { asyncHandler as h } from '../utils/asyncHandler';

export const habitRouter = Router();
habitRouter.use(authenticate);
habitRouter.get('/', h(listHabits));
habitRouter.post('/', h(createHabit));
habitRouter.get('/:id', h(getHabit));
habitRouter.patch('/:id', h(updateHabit));
habitRouter.delete('/:id', h(deleteHabit));

export const goalRouter = Router();
goalRouter.use(authenticate);
goalRouter.get('/', h(listGoals));
goalRouter.post('/', h(createGoal));
goalRouter.get('/:id', h(getGoal));
goalRouter.patch('/:id', h(updateGoal));
goalRouter.delete('/:id', h(deleteGoal));
