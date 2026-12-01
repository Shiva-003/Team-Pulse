import express from 'express';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from './app';
import { createLimiter } from './middleware/rateLimit.middleware';
import { asyncHandler } from './utils/asyncHandler';
import { globalErrorHandler } from './utils/globalErrorHandler';

const app = createApp();

describe('habit-service hardening', () => {
  it('sets security headers and hides the framework', async () => {
    const res = await request(app).get('/health');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['strict-transport-security']).toBeTruthy();
    expect(res.headers['x-frame-options']).toBeTruthy();
  });

  it('assigns a request id, and propagates a valid incoming one', async () => {
    const generated = await request(app).get('/health');
    expect(generated.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
    const echoed = await request(app).get('/health').set('x-request-id', 'trace-abc');
    expect(echoed.headers['x-request-id']).toBe('trace-abc');
    const tooLong = await request(app).get('/health').set('x-request-id', 'x'.repeat(500));
    expect(tooLong.headers['x-request-id']).not.toBe('x'.repeat(500));
  });

  it('CORS allows only the configured origin and supports credentials', async () => {
    const ok = await request(app).get('/health').set('Origin', 'http://localhost:5173');
    expect(ok.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(ok.headers['access-control-allow-credentials']).toBe('true');
    const evil = await request(app).get('/health').set('Origin', 'https://evil.example');
    expect(evil.headers['access-control-allow-origin']).not.toBe('https://evil.example');
    expect(evil.headers['access-control-allow-origin']).not.toBe('*');
  });

  it('rejects oversized bodies with 413 in the standard envelope (not a 500)', async () => {
    const res = await request(app).post('/health').send({ blob: 'x'.repeat(200_000) });
    expect(res.status).toBe(413);
    expect(res.body).toMatchObject({ success: false, error: { code: 'PAYLOAD_TOO_LARGE' } });
  });

  it('does not leak stack traces or internals on unexpected errors', async () => {
    const boom = express();
    boom.get('/x', asyncHandler(async () => { throw new Error('db password is hunter2'); }));
    boom.use(globalErrorHandler);
    const res = await request(boom).get('/x');
    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe('INTERNAL_ERROR');
    expect(JSON.stringify(res.body)).not.toMatch(/at .*\.ts|node_modules|stack/);
  });

  it('async handler errors reach the error handler instead of hanging the request', async () => {
    const a = express();
    a.get('/x', asyncHandler(async () => { await Promise.reject(new Error('later')); }));
    a.use(globalErrorHandler);
    expect((await request(a).get('/x')).status).toBe(500);
  });

  it('rate limiter returns 429 with the standard envelope once the limit is exceeded', async () => {
    const a = express();
    a.use(createLimiter({ limit: 3, skip: () => false }));
    a.get('/x', (_req, res) => res.json({ ok: true }));
    for (let i = 0; i < 3; i++) expect((await request(a).get('/x')).status).toBe(200);
    const limited = await request(a).get('/x');
    expect(limited.status).toBe(429);
    expect(limited.body).toMatchObject({ success: false, error: { code: 'RATE_LIMITED' } });
    expect(limited.headers['ratelimit']).toBeDefined();
  });

  it('counts requests per user, so users behind one IP do not share a limit', async () => {
    const secret = process.env.JWT_ACCESS_SECRET as string;
    const tokenOf = (sub: string) => `Bearer ${jwt.sign({ sub, role: 'employee' }, secret, { algorithm: 'HS256' })}`;
    const a = express();
    a.use(createLimiter({ limit: 2, skip: () => false }));
    a.get('/x', (_req, res) => res.json({ ok: true }));

    for (let i = 0; i < 2; i++) expect((await request(a).get('/x').set('Authorization', tokenOf('anna'))).status).toBe(200);
    expect((await request(a).get('/x').set('Authorization', tokenOf('anna'))).status).toBe(429);
    // same IP, different user: own bucket
    expect((await request(a).get('/x').set('Authorization', tokenOf('ben'))).status).toBe(200);
  });

  it('a forged token does not get its own bucket (it falls back to the IP)', async () => {
    const a = express();
    a.use(createLimiter({ limit: 2, skip: () => false }));
    a.get('/x', (_req, res) => res.json({ ok: true }));
    for (let i = 0; i < 2; i++) {
      const fake = jwt.sign({ sub: `fake-${i}`, role: 'admin' }, 'some-other-secret-value-123456');
      expect((await request(a).get('/x').set('Authorization', `Bearer ${fake}`)).status).toBe(200);
    }
    const fake3 = jwt.sign({ sub: 'fake-3', role: 'admin' }, 'some-other-secret-value-123456');
    expect((await request(a).get('/x').set('Authorization', `Bearer ${fake3}`)).status).toBe(429);
  });

  it('health endpoints are not rate limited (ALB checks)', async () => {
    for (let i = 0; i < 5; i++) expect((await request(app).get('/health')).status).toBe(200);
  });
});
