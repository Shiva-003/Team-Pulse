import { Router } from 'express';
import { live, ready } from '../controllers/health.controller';

export const healthRouter = Router();
healthRouter.get('/health', live);
healthRouter.get('/health/ready', ready);
