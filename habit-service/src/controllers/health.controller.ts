import type { RequestHandler } from 'express';
import { SERVICE_NAME } from '../config';
import { checkDb } from '../db/pool';
import { ApiResponse } from '../utils/ApiResponse';

// Liveness check for the load balancer
export const live: RequestHandler = (_req, res) => {
  ApiResponse.ok(res, { service: SERVICE_NAME, status: 'ok', uptime: Math.round(process.uptime()) });
};

// Readiness check, includes the database
export const ready: RequestHandler = async (_req, res) => {
  const db = await checkDb();
  const body = { service: SERVICE_NAME, status: db ? 'ready' : 'degraded', checks: { postgres: db } };
  if (db) return ApiResponse.ok(res, body);
  return res.status(503).json({ success: false, error: { code: 'NOT_READY', message: 'Dependency unavailable', details: body } });
};
