import type { RequestHandler } from 'express';
import type { Role } from '../types/auth';
import { ApiError } from '../utils/ApiError';

// Role check. Use after `authenticate`.
export const authorize =
  (...allowed: Role[]): RequestHandler =>
  (req, _res, next) => {
    if (!req.user) return next(ApiError.unauthorized());
    if (!allowed.includes(req.user.role)) return next(ApiError.forbidden());
    return next();
  };
