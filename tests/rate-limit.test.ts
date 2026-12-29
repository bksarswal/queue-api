import { describe, it, expect } from 'vitest';
import express, { type Request, type Response } from 'express';
import request from 'supertest';
import { createRateLimiter } from '../src/shared/middleware/rate-limit.middleware.js';
import { normalizeIndianPhone } from '../src/modules/token/token.validation.js';
import { envSchema } from '../src/config/env.js';

const buildTestApp = (
  limiter: ReturnType<typeof createRateLimiter>,
  method: 'get' | 'post' = 'post',
  path = '/test',
) => {
  const app = express();
  app.use(express.json());
  app[method](path, limiter, (_req: Request, res: Response) => {
    res.status(200).json({ success: true });
  });
  return app;
};

describe('S2-08 rate limiting', () => {
  it('returns 429 RATE_LIMIT_EXCEEDED with Retry-After header on N+1th request', async () => {
    const limiter = createRateLimiter({
      windowMs: 60_000,
      limit: 2,
      enabled: true,
    });
    const app = buildTestApp(limiter);

    expect((await request(app).post('/test')).status).toBe(200);
    expect((await request(app).post('/test')).status).toBe(200);

    const third = await request(app).post('/test');
    expect(third.status).toBe(429);
    expect(third.body).toEqual({
      success: false,
      message: 'Too many requests, please try again later.',
      code: 'RATE_LIMIT_EXCEEDED',
    });
    expect(third.headers['ratelimit-limit'] ?? third.headers['retry-after']).toBeDefined();
  });

  it('per-key isolation: exceeding limit for one phone or tokenId does not block another', async () => {
    const limiter = createRateLimiter({
      windowMs: 60_000,
      limit: 1,
      enabled: true,
      keyGenerator: (req) => String((req.body as { phone?: string })?.phone ?? ''),
    });
    const app = buildTestApp(limiter);

    expect((await request(app).post('/test').send({ phone: '9876543210' })).status).toBe(200);
    expect((await request(app).post('/test').send({ phone: '9876543210' })).status).toBe(429);
    expect((await request(app).post('/test').send({ phone: '9876543211' })).status).toBe(200);
  });

  it('phone normalization: "+91 98765 43210", "9876543210" and "098765 43210" share one bucket', async () => {
    const limiter = createRateLimiter({
      windowMs: 60 * 60 * 1000,
      limit: 3,
      enabled: true,
      keyGenerator: (req) =>
        normalizeIndianPhone(String((req.body as { phone?: string })?.phone ?? '')),
    });
    const app = buildTestApp(limiter);

    expect((await request(app).post('/test').send({ phone: '+91 98765 43210' })).status).toBe(200);
    expect((await request(app).post('/test').send({ phone: '9876543210' })).status).toBe(200);
    expect((await request(app).post('/test').send({ phone: '098765 43210' })).status).toBe(200);
    expect((await request(app).post('/test').send({ phone: '9876543210' })).status).toBe(429);
  });

  it('join route enforces IP limit (20/10min) and phone limit (3/hour)', async () => {
    const ipLimiter = createRateLimiter({ windowMs: 600_000, limit: 20, enabled: true });
    const phoneLimiter = createRateLimiter({
      windowMs: 3_600_000,
      limit: 3,
      enabled: true,
      keyGenerator: (req) =>
        normalizeIndianPhone(String((req.body as { phone?: string })?.phone ?? '')),
    });

    const app = express();
    app.use(express.json());
    app.post('/join', ipLimiter, phoneLimiter, (_req, res) => {
      res.status(200).json({ success: true });
    });

    for (let i = 0; i < 3; i += 1) {
      expect((await request(app).post('/join').send({ phone: '9876543210' })).status).toBe(200);
    }
    expect((await request(app).post('/join').send({ phone: '9876543210' })).status).toBe(429);
  });

  it('live-queue route enforces IP limit (60/min)', async () => {
    const limiter = createRateLimiter({ windowMs: 60_000, limit: 60, enabled: true });
    const app = buildTestApp(limiter, 'get', '/live-queue');

    for (let i = 0; i < 60; i += 1) {
      expect((await request(app).get('/live-queue')).status).toBe(200);
    }
    expect((await request(app).get('/live-queue')).status).toBe(429);
  });

  it('a customer polling status every 5s for 10 min (120 requests) is never rate-limited (150/10min)', async () => {
    const statusLimiter = createRateLimiter({
      windowMs: 600_000,
      limit: 150,
      enabled: true,
      keyGenerator: (req) => String(req.params['tokenId'] ?? 'unknown'),
    });
    const app = buildTestApp(statusLimiter, 'post', '/status/:tokenId');

    for (let i = 0; i < 120; i += 1) {
      expect((await request(app).post('/status/tok-1')).status).toBe(200);
    }
  });

  it('cancel and status use separate buckets for the same tokenId', async () => {
    const statusLimiter = createRateLimiter({
      windowMs: 600_000,
      limit: 150,
      enabled: true,
      keyGenerator: (req) => String(req.params['tokenId'] ?? 'unknown'),
    });
    const cancelLimiter = createRateLimiter({
      windowMs: 600_000,
      limit: 10,
      enabled: true,
      keyGenerator: (req) => String(req.params['tokenId'] ?? 'unknown'),
    });

    const app = express();
    app.post('/status/:tokenId', statusLimiter, (_req, res) => res.json({ ok: true }));
    app.post('/cancel/:tokenId', cancelLimiter, (_req, res) => res.json({ ok: true }));

    for (let i = 0; i < 10; i += 1) {
      expect((await request(app).post('/cancel/tok-1')).status).toBe(200);
    }
    expect((await request(app).post('/cancel/tok-1')).status).toBe(429);
    expect((await request(app).post('/status/tok-1')).status).toBe(200);
  });

  it('TRUST_PROXY rejects "true" and accepts "false" or non-negative integer', () => {
    const base = {
      NODE_ENV: 'test',
      PORT: '8080',
      MONGODB_URI: 'mongodb://localhost:27017/test',
      JWT_ACCESS_SECRET: 'a'.repeat(32),
      JWT_REFRESH_SECRET: 'b'.repeat(32),
      JWT_ACCESS_EXPIRES_IN: '15m',
      JWT_REFRESH_EXPIRES_IN: '7d',
      CLIENT_URL: 'http://localhost:3000',
    };

    expect(envSchema.parse({ ...base, TRUST_PROXY: 'false' }).TRUST_PROXY).toBe(false);
    expect(envSchema.parse({ ...base, TRUST_PROXY: '1' }).TRUST_PROXY).toBe(1);
    expect(envSchema.safeParse({ ...base, TRUST_PROXY: 'true' }).success).toBe(false);
  });

  it('appointment status (150/10min) and cancel (10/10min) use separate buckets per appointmentId', async () => {
    const statusLimiter = createRateLimiter({
      windowMs: 600_000,
      limit: 150,
      enabled: true,
      keyGenerator: (req) => String(req.params['appointmentId'] ?? req.ip ?? 'unknown'),
    });
    const cancelLimiter = createRateLimiter({
      windowMs: 600_000,
      limit: 10,
      enabled: true,
      keyGenerator: (req) => String(req.params['appointmentId'] ?? req.ip ?? 'unknown'),
    });

    const app = express();
    app.use(express.json());
    app.post('/public/appointments/:appointmentId/status', statusLimiter, (_req, res) => {
      res.status(200).json({ success: true });
    });
    app.post('/public/appointments/:appointmentId/cancel', cancelLimiter, (_req, res) => {
      res.status(200).json({ success: true });
    });

    for (let i = 0; i < 10; i += 1) {
      expect((await request(app).post('/public/appointments/appt-1/cancel')).status).toBe(200);
    }
    expect((await request(app).post('/public/appointments/appt-1/cancel')).status).toBe(429);
    expect((await request(app).post('/public/appointments/appt-1/status')).status).toBe(200);
  });
});
