import express from 'express';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from './app';
import { authenticate } from './middleware/authentication.middleware';
import { authorize } from './middleware/authorize.middleware';
import { ApiError } from './utils/ApiError';
import { globalErrorHandler } from './utils/globalErrorHandler';

const secret = process.env.JWT_ACCESS_SECRET as string;
const tokenFor = (role: string, opts: jwt.SignOptions = {}) =>
  jwt.sign({ sub: 'user-1', role, name: 'Test User', teamIds: ['t1'] }, secret, { algorithm: 'HS256', expiresIn: '5m', ...opts });

describe('recommendation-service app shell', () => {
  const app = createApp();

  it('GET /health returns the success envelope', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toMatchObject({ service: 'recommendation-service', status: 'ok' });
  });

  it('unknown routes return the error envelope with 404', async () => {
    const res = await request(app).get('/nope');
    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ success: false, error: { code: 'NOT_FOUND' } });
  });

  it('malformed JSON returns 400, not 500', async () => {
    const res = await request(app).post('/health').set('Content-Type', 'application/json').send('{bad');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('BAD_REQUEST');
  });
});

describe('authentication and authorization middleware', () => {
  const app = express();
  app.get('/any', authenticate, (req, res) => res.json({ user: req.user }));
  app.get('/admin', authenticate, authorize('admin'), (_req, res) => res.json({ ok: true }));
  app.get('/boom', () => {
    throw ApiError.conflict('dup');
  });
  app.use(globalErrorHandler);

  it('rejects requests without a token (401)', async () => {
    expect((await request(app).get('/any')).status).toBe(401);
  });

  it('rejects a tampered token (401)', async () => {
    const bad = jwt.sign({ sub: 'u', role: 'admin' }, 'a-different-secret-entirely-123');
    expect((await request(app).get('/any').set('Authorization', `Bearer ${bad}`)).status).toBe(401);
  });

  it('rejects an expired token (401)', async () => {
    const expired = tokenFor('employee', { expiresIn: -10 });
    expect((await request(app).get('/any').set('Authorization', `Bearer ${expired}`)).status).toBe(401);
  });

  it('rejects an unknown role claim (401)', async () => {
    const odd = tokenFor('superuser');
    expect((await request(app).get('/any').set('Authorization', `Bearer ${odd}`)).status).toBe(401);
  });

  it('accepts a valid token and exposes req.user', async () => {
    const res = await request(app).get('/any').set('Authorization', `Bearer ${tokenFor('employee')}`);
    expect(res.status).toBe(200);
    expect(res.body.user).toEqual({ id: 'user-1', role: 'employee', name: 'Test User', teamIds: ['t1'], managedTeamIds: [], teamNames: {} });
  });

  it('enforces roles (403 for wrong role, 200 for allowed)', async () => {
    const forbidden = await request(app).get('/admin').set('Authorization', `Bearer ${tokenFor('manager')}`);
    expect(forbidden.status).toBe(403);
    const allowed = await request(app).get('/admin').set('Authorization', `Bearer ${tokenFor('admin')}`);
    expect(allowed.status).toBe(200);
  });

  it('maps ApiError to its status and envelope', async () => {
    const res = await request(app).get('/boom');
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ success: false, error: { code: 'CONFLICT', message: 'dup' } });
  });
});
