import type { RequestHandler } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config';
import { ROLES, type AccessTokenPayload } from '../types/auth';
import { ApiError } from '../utils/ApiError';

// Token claims are untrusted, so keep only values of the expected type.
function stringMap(value: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!value || typeof value !== 'object') return out;
  for (const [key, item] of Object.entries(value)) {
    if (typeof item === 'string') out[key] = item;
  }
  return out;
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item) => typeof item === 'string');
}

// Checks the Bearer token and sets req.user.
export const authenticate: RequestHandler = (req, _res, next) => {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    return next(ApiError.unauthorized());
  }

  try {
    const payload = jwt.verify(header.slice(7), config.JWT_ACCESS_SECRET, {
      algorithms: ['HS256'],
    }) as Partial<AccessTokenPayload>;

    if (!payload.sub || !payload.role || !ROLES.includes(payload.role)) {
      return next(ApiError.unauthorized('Invalid token'));
    }
    req.user = {
      id: payload.sub,
      role: payload.role,
      name: typeof payload.name === 'string' ? payload.name : '',
      teamIds: stringList(payload.teamIds),
      managedTeamIds: stringList(payload.managedTeamIds),
      teamNames: stringMap(payload.teamNames),
    };
    return next();
  } catch {
    return next(ApiError.unauthorized('Invalid or expired token'));
  }
};
