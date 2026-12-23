import { describe, it, expect } from 'vitest';
import express from 'express';
import request from 'supertest';
import { createApiLimiter, createPreviewLimiter } from '../../src/middleware/limiters.js';
import { noStore } from '../../src/middleware/noStore.js';

function makeApp(limiter, path = '/api') {
  const app = express();
  app.set('trust proxy', 1);
  app.use(path, noStore);
  app.use(path, limiter);
  app.get('/api/thing', (req, res) => res.json({ ok: true }));
  app.get('/api/health', (req, res) => res.json({ status: 'ok' }));
  app.post('/api/expenses/preview', (req, res) => res.json({ ok: true }));
  return app;
}

const from = (app, ip, route = '/api/thing') => request(app).get(route).set('X-Forwarded-For', ip);

describe('the overall request limit', () => {
  it('allows the limit, then answers 429 with a clear message and a wait time', async () => {
    const app = makeApp(createApiLimiter({ limit: 3, enabled: () => true }));
    for (let i = 0; i < 3; i += 1) expect((await from(app, '1.1.1.1')).status).toBe(200);
    const blocked = await from(app, '1.1.1.1');
    expect(blocked.status).toBe(429);
    expect(blocked.body).toEqual({ message: 'Too many requests. Please slow down and try again in a few minutes.' });
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('counts each person separately, by the address the proxy reports', async () => {
    const app = makeApp(createApiLimiter({ limit: 2, enabled: () => true }));
    for (let i = 0; i < 2; i += 1) await from(app, '1.1.1.1');
    expect((await from(app, '1.1.1.1')).status).toBe(429);
    expect((await from(app, '2.2.2.2')).status).toBe(200);
    expect((await from(app, '3.3.3.3')).status).toBe(200);
  });

  it('never blocks the health check, so the host can always see the server is alive', async () => {
    const app = makeApp(createApiLimiter({ limit: 1, enabled: () => true }));
    for (let i = 0; i < 10; i += 1) expect((await from(app, '1.1.1.1', '/api/health')).status).toBe(200);
    expect((await from(app, '1.1.1.1')).status).toBe(200);
    expect((await from(app, '1.1.1.1')).status).toBe(429);
  });

  it('is switched off while testing, so it never breaks the test suite', async () => {
    const app = makeApp(createApiLimiter({ limit: 1 }));
    for (let i = 0; i < 5; i += 1) expect((await from(app, '1.1.1.1')).status).toBe(200);
  });
});

describe('the default switch', () => {
  it('turns the limit on by itself everywhere except when testing', async () => {
    const before = process.env.NODE_ENV;
    try {
      for (const mode of ['production', 'development']) {
        process.env.NODE_ENV = mode;
        const app = makeApp(createApiLimiter({ limit: 2 }));
        expect((await from(app, '9.9.9.9')).status, mode).toBe(200);
        expect((await from(app, '9.9.9.9')).status, mode).toBe(200);
        expect((await from(app, '9.9.9.9')).status, mode).toBe(429);
      }
      process.env.NODE_ENV = 'test';
      const quiet = makeApp(createApiLimiter({ limit: 1 }));
      for (let i = 0; i < 3; i += 1) expect((await from(quiet, '9.9.9.9')).status).toBe(200);
    } finally {
      process.env.NODE_ENV = before;
    }
  });

  it('does the same for the preview limit', async () => {
    const before = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = 'production';
      const app = express();
      app.set('trust proxy', 1);
      app.use('/api/expenses/preview', createPreviewLimiter({ limit: 1 }));
      app.post('/api/expenses/preview', (req, res) => res.json({ ok: true }));
      const post = () => request(app).post('/api/expenses/preview').set('X-Forwarded-For', '8.8.8.8');
      expect((await post()).status).toBe(200);
      expect((await post()).status).toBe(429);
    } finally {
      process.env.NODE_ENV = before;
    }
  });
});

describe('the preview limit', () => {
  it('is stricter, and only applies to the preview address', async () => {
    const app = express();
    app.set('trust proxy', 1);
    app.use('/api/expenses/preview', createPreviewLimiter({ limit: 2, enabled: () => true }));
    app.post('/api/expenses/preview', (req, res) => res.json({ ok: true }));
    app.get('/api/expenses', (req, res) => res.json({ ok: true }));

    const post = () => request(app).post('/api/expenses/preview').set('X-Forwarded-For', '1.1.1.1');
    expect((await post()).status).toBe(200);
    expect((await post()).status).toBe(200);
    const blocked = await post();
    expect(blocked.status).toBe(429);
    expect(blocked.body.message).toBe('Too many previews. Please wait a moment.');
    expect((await request(app).get('/api/expenses').set('X-Forwarded-For', '1.1.1.1')).status).toBe(200);
  });
});

describe('the no-store header', () => {
  it('tells every cache not to keep private answers', async () => {
    const app = makeApp(createApiLimiter({ enabled: () => false }));
    expect((await from(app, '1.1.1.1')).headers['cache-control']).toBe('no-store');
    expect((await from(app, '1.1.1.1', '/api/health')).headers['cache-control']).toBe('no-store');
  });
});