import { describe, it, expect, vi } from 'vitest';
import { logServerError, redact, stackFrames, summarizeError } from '../../src/utils/safeError.js';

const HASH = '$2b$12$abcdefghijklmnopqrstuuABCDEFGHIJKLMNOPQRSTUVWXYZ01234';
const JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1MSIsInR2IjowfQ.dBjftJeZ4CVPmB92K27uhbUJU1p1r';

describe('hiding secrets in text', () => {
  it('hides values next to words like password, token, secret, authorization and cookie', () => {
    const cases = [
      ['password: "hunter2"', 'password: [hidden]'],
      ["password='hunter2'", 'password=[hidden]'],
      ['{"passwordHash":"abc123"}', '{"passwordHash":[hidden]}'],
      ['token=abcdef123456 next', 'token=[hidden] next'],
      ['Authorization: Bearer xyz', 'Authorization: [hidden] xyz'],
      ['cookie: splitmate_token=zzz', 'cookie: [hidden]'],
      ['JWT_SECRET=supersecretvalue,', 'JWT_SECRET=[hidden],'],
    ];
    for (const [input, expected] of cases) expect(redact(input), input).toBe(expected);
  });

  it('hides web tokens, password hashes and database addresses wherever they appear', () => {
    expect(redact(`bad token ${JWT} seen`)).toBe('bad token [jwt hidden] seen');
    expect(redact(`stored ${HASH} ok`)).toBe('stored [hash hidden] ok');
    expect(redact('connect postgres://user:pw@db.example.com:5432/app failed')).toBe('connect postgres://[hidden] failed');
    expect(redact('postgresql://u:p@h/db')).toBe('postgres://[hidden]');
  });

  it('leaves ordinary text alone', () => {
    expect(redact('Cannot read properties of undefined (reading "id")')).toBe('Cannot read properties of undefined (reading "id")');
  });
});

describe('summarising an error', () => {
  it('keeps the kind, the code and a short cleaned message', () => {
    const error = Object.assign(new Error(`connection failed password=hunter2 ${'x'.repeat(500)}`), { name: 'ConnectionError', code: 'ECONNREFUSED' });
    const summary = summarizeError(error);
    expect(summary.name).toBe('ConnectionError');
    expect(summary.code).toBe('ECONNREFUSED');
    expect(summary.message).not.toContain('hunter2');
    expect(summary.message.length).toBeLessThanOrEqual(300);
  });

  it('shows nothing of a Prisma error beyond its kind and code, because those messages repeat the data being saved', () => {
    class PrismaClientValidationError extends Error {
      constructor() {
        super(`Invalid prisma.user.create() invocation: data: { email: "a@b.co", passwordHash: "${HASH}" }`);
        this.name = 'PrismaClientValidationError';
      }
    }
    const summary = summarizeError(new PrismaClientValidationError());
    expect(JSON.stringify(summary)).not.toMatch(/a@b\.co|passwordHash|\$2b/);
    expect(summary).toEqual({ name: 'PrismaClientValidationError', message: 'Details hidden. See the error code.' });

    const known = Object.assign(new Error('x'), { name: 'PrismaClientKnownRequestError', code: 'P2025' });
    expect(summarizeError(known).code).toBe('P2025');
  });

  it('copes with things that are not errors', () => {
    expect(summarizeError(null)).toEqual({ name: 'Error', message: '' });
    expect(summarizeError('boom')).toEqual({ name: 'Error', message: '' });
  });
});

describe('the stack', () => {
  it('lists only the lines that say where it happened, never the message', () => {
    const error = new Error('secret message line one\nline two password=hunter2');
    const frames = stackFrames(error);
    expect(frames.length).toBeGreaterThan(0);
    expect(frames.length).toBeLessThanOrEqual(8);
    expect(frames.every((line) => line.startsWith('at '))).toBe(true);
    expect(JSON.stringify(frames)).not.toMatch(/secret message|hunter2/);
    expect(stackFrames(undefined)).toEqual([]);
  });
});

describe('logging a server error', () => {
  it('says what request it was and who made it, without the query string, the body or the cookies', () => {
    const log = vi.fn();
    const req = { method: 'POST', path: '/api/profile/password', user: { id: 'u9' }, headers: { cookie: 'splitmate_token=zzz' }, body: { password: 'hunter2' }, originalUrl: '/api/profile/password?token=abc' };
    logServerError(new Error('boom password=hunter2'), req, log);

    const [line, summary, frames] = log.mock.calls[0];
    expect(line).toBe('[error] POST /api/profile/password user=u9');
    expect(summary.message).toBe('boom password=[hidden]');
    expect(Array.isArray(frames)).toBe(true);
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/hunter2|splitmate_token|token=abc/);
  });

  it('marks a request from nobody logged in', () => {
    const log = vi.fn();
    logServerError(new Error('x'), { method: 'GET', path: '/api/x' }, log);
    expect(log.mock.calls[0][0]).toBe('[error] GET /api/x user=-');
  });
});