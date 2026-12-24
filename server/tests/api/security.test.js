import { describe, it, expect } from 'vitest';
import request from 'supertest';
import app from '../../src/app.js';
import { env } from '../../src/config/env.js';

describe('security headers', () => {
  it('are on every answer, and private answers are never cached', async () => {
    const health = await request(app).get('/api/health');
    expect(health.status).toBe(200);
    expect(health.headers['x-content-type-options']).toBe('nosniff');
    expect(health.headers['x-powered-by']).toBeUndefined();
    expect(health.headers['x-frame-options']).toBeTruthy();
    expect(health.headers['strict-transport-security']).toBeTruthy();
    expect(health.headers['cache-control']).toBe('no-store');

    const private401 = await request(app).get('/api/auth/me');
    expect(private401.status).toBe(401);
    expect(private401.headers['cache-control']).toBe('no-store');
  });
});

describe('cross-origin rules', () => {
  it('let your own site call the API with its login cookie', async () => {
    const res = await request(app).get('/api/health').set('Origin', env.CLIENT_URL);
    expect(res.headers['access-control-allow-origin']).toBe(env.CLIENT_URL);
    expect(res.headers['access-control-allow-credentials']).toBe('true');
  });

  it('never name another site, or everyone, as allowed, for normal requests and for pre-flight checks', async () => {
    const normal = await request(app).get('/api/health').set('Origin', 'https://evil.example');
    expect(normal.headers['access-control-allow-origin']).not.toBe('https://evil.example');
    expect(normal.headers['access-control-allow-origin']).not.toBe('*');

    const preflight = await request(app)
      .options('/api/auth/login')
      .set('Origin', 'https://evil.example')
      .set('Access-Control-Request-Method', 'POST');
    expect(preflight.headers['access-control-allow-origin']).not.toBe('https://evil.example');
    expect(preflight.headers['access-control-allow-origin']).not.toBe('*');
  });
});

describe('cross-site form posts', () => {
  it('are refused, and never log anyone in', async () => {
    const form = await request(app).post('/api/auth/login').type('form').send({ email: 'a@example.com', password: 'whatever1' });
    expect(form.status).toBeGreaterThanOrEqual(400);
    expect(form.status).toBeLessThan(500);
    expect(form.headers['set-cookie']).toBeUndefined();

    const plain = await request(app).post('/api/auth/login').set('Content-Type', 'text/plain').send('{"email":"a@example.com","password":"whatever1"}');
    expect(plain.status).toBeGreaterThanOrEqual(400);
    expect(plain.status).toBeLessThan(500);
    expect(plain.headers['set-cookie']).toBeUndefined();
  });
});

describe('bad requests', () => {
  it('broken JSON is the sender’s mistake, and says nothing about the server', async () => {
    const res = await request(app).post('/api/auth/login').set('Content-Type', 'application/json').send('{"email": ');
    expect(res.status).toBe(400);
    expect(typeof res.body.message).toBe('string');
    expect(JSON.stringify(res.body)).not.toMatch(/stack|SyntaxError|node_modules/i);
  });

  it('a body over the 1 MB limit is refused, not crashed on', async () => {
    const res = await request(app).post('/api/auth/login').set('Content-Type', 'application/json').send(JSON.stringify({ email: 'a@example.com', password: 'x'.repeat(2 * 1024 * 1024) }));
    expect(res.status).toBe(413);
  });

  it('an unknown address gets a plain not-found answer', async () => {
    const res = await request(app).get('/api/nothing-here');
    expect(res.status).toBe(404);
    expect(typeof res.body.message).toBe('string');
    expect(JSON.stringify(res.body)).not.toMatch(/stack|node_modules/i);
  });

  it('a forged or garbage login cookie is just treated as logged out', async () => {
    for (const cookie of ['splitmate_token=garbage', 'splitmate_token=a.b.c', 'splitmate_token=']) {
      const res = await request(app).get('/api/auth/me').set('Cookie', cookie);
      expect(res.status, cookie).toBe(401);
    }
  });
});