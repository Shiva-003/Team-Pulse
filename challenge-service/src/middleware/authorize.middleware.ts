import type { RequestHandler } from 'express';
import type { Role } from '../types/auth';
import { ApiError } from '../utils/ApiError';

// role check, use after authenticate
export const authorize =
  (...allowed: Role[]): RequestHandler =>
  (req, _res, next) => {
    if (!req.user) return next(ApiError.unauthorized());
    if (!allowed.includes(req.user.role)) return next(ApiError.forbidden());
    return next();
  };
