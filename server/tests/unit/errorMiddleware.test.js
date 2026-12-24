import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import { AppError } from '../../src/utils/AppError.js';

const envState = { NODE_ENV: 'development' };
vi.mock('../../src/config/env.js', () => ({ env: envState }));

const { errorHandler, notFound } = await import('../../src/middleware/errorMiddleware.js');

const HASH = '$2b$12$abcdefghijklmnopqrstuuABCDEFGHIJKLMNOPQRSTUVWXYZ01234';

function makeApp() {
  const app = express();
  app.use(express.json({ limit: '1kb' }));
  app.post('/json', (req, res) => res.json({ ok: true }));
  app.get('/app-error', () => {
    throw new AppError(422, 'Nope', { field: 'bad' });
  });
  app.get('/app-error-plain', () => {
    throw new AppError(403, 'Not yours');
  });
  app.get('/boom', () => {
    throw new Error('boom password=hunter2');
  });
  app.get('/prisma', () => {
    const error = new Error(`Invalid invocation: passwordHash: "${HASH}"`);
    error.name = 'PrismaClientValidationError';
    throw error;
  });
  app.get('/duplicate', () => {
    throw Object.assign(new Error('unique'), { code: 'P2002' });
  });
  app.use(notFound);
  app.use(errorHandler);
  return app;
}

let logged;

beforeEach(() => {
  envState.NODE_ENV = 'development';
  logged = vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => logged.mockRestore());

describe('answering errors', () => {
  it('passes on the message and field details of an error the app raised on purpose', async () => {
    const detailed = await request(makeApp()).get('/app-error');
    expect(detailed.status).toBe(422);
    expect(detailed.body).toEqual({ message: 'Nope', errors: { field: 'bad' } });
    const plain = await request(makeApp()).get('/app-error-plain');
    expect(plain.body).toEqual({ message: 'Not yours' });
    expect(logged).not.toHaveBeenCalled();
  });

  it('treats broken JSON, an oversized body and an unsupported encoding as the sender’s mistake', async () => {
    const app = makeApp();
    const broken = await request(app).post('/json').set('Content-Type', 'application/json').send('{"a": ');
    expect(broken.status).toBe(400);
    expect(broken.body).toEqual({ message: 'Request body is not valid JSON' });

    const big = await request(app).post('/json').set('Content-Type', 'application/json').send(JSON.stringify({ a: 'x'.repeat(5000) }));
    expect(big.status).toBe(413);

    const encoded = await request(app).post('/json').set('Content-Type', 'application/json').set('Content-Encoding', 'nonsense').send('{}');
    expect(encoded.status).toBe(415);
    expect(encoded.body).toEqual({ message: 'The request could not be understood' });
    expect(logged).not.toHaveBeenCalled();
  });

  it('answers a duplicate-value database error with 409', async () => {
    const res = await request(makeApp()).get('/duplicate');
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ message: 'That value is already in use' });
  });

  it('says only "something went wrong" for an unexpected error, and logs it safely', async () => {
    const res = await request(makeApp()).get('/boom?token=abc');
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ message: 'Something went wrong on our side. Please try again.' });
    expect(JSON.stringify(res.body)).not.toMatch(/boom|hunter2/);

    expect(logged).toHaveBeenCalledTimes(1);
    const output = JSON.stringify(logged.mock.calls);
    expect(output).toContain('[error] GET /boom user=-');
    expect(output).not.toMatch(/hunter2|token=abc/);
  });

  it('never writes the data inside a Prisma error to the log', async () => {
    const res = await request(makeApp()).get('/prisma');
    expect(res.status).toBe(500);
    const output = JSON.stringify(logged.mock.calls);
    expect(output).toContain('PrismaClientValidationError');
    expect(output).not.toMatch(/passwordHash|\$2b\$/);
  });

  it('stays quiet while testing', async () => {
    envState.NODE_ENV = 'test';
    await request(makeApp()).get('/boom');
    expect(logged).not.toHaveBeenCalled();
  });

  it('gives an unknown address a not-found answer that does not echo the query string', async () => {
    const res = await request(makeApp()).get('/nothing/here?token=abc&password=hunter2');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ message: 'Route not found: GET /nothing/here' });
  });
});