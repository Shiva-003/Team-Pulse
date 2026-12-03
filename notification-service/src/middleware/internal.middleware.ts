import { timingSafeEqual } from 'node:crypto';
import type { RequestHandler } from 'express';
import { config } from '../config';
import { ApiError } from '../utils/ApiError';

// Guards /internal/* routes with the shared key. The ALB does not route these paths.
export const requireInternalKey: RequestHandler = (req, _res, next) => {
  const provided = Buffer.from(String(req.headers['x-internal-key'] ?? ''));
  const expected = Buffer.from(config.INTERNAL_API_KEY);
  if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
    return next(ApiError.unauthorized('Invalid internal key'));
  }
  return next();
};
