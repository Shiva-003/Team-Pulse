import type { RequestHandler } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config';
import { ROLES, type AccessTokenPayload } from '../types/auth';
import { ApiError } from '../utils/ApiError';

function names(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object') return {};
  const entries: Array<[string, string]> = [];
  for (const [key, name] of Object.entries(value)) {
    if (typeof name === 'string') entries.push([key, name]);
  }
  return Object.fromEntries(entries);
}

function strings(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((x) => typeof x === 'string');
}

// check the Bearer token and set req.user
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
      teamIds: strings(payload.teamIds),
      managedTeamIds: strings(payload.managedTeamIds),
      teamNames: names(payload.teamNames),
    };
    return next();
  } catch {
    return next(ApiError.unauthorized('Invalid or expired token'));
  }
};
