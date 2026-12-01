import type { Request } from 'express';
import rateLimit, { type Options } from 'express-rate-limit';
import jwt from 'jsonwebtoken';
import { config } from '../config';

const body = { success: false, error: { code: 'RATE_LIMITED', message: 'Too many requests, slow down' } };

// Count requests per user when the token is valid, otherwise per IP.
// Without this, calls between services (all from one IP) would share a single bucket.
function clientKey(req: Request): string {
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) {
    try {
      const payload = jwt.verify(header.slice(7), config.JWT_ACCESS_SECRET, { algorithms: ['HS256'] });
      if (typeof payload === 'object' && typeof payload.sub === 'string') return `user:${payload.sub}`;
    } catch {
      // bad token: fall through to the IP
    }
  }
  return req.ip ?? 'unknown';
}

export function createLimiter(opts: Partial<Options> = {}) {
  return rateLimit({
    windowMs: 60_000,
    limit: config.RATE_LIMIT_PER_MIN,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: body,
    keyGenerator: clientKey,
    skip: () => config.NODE_ENV === 'test',
    ...opts,
  });
}

// Stricter limit for login-type endpoints.
export const authLimiter = (opts: Partial<Options> = {}) =>
  createLimiter({
    windowMs: 15 * 60_000,
    limit: config.AUTH_RATE_LIMIT ?? (config.NODE_ENV === 'production' ? 20 : 500),
    ...opts,
  });
