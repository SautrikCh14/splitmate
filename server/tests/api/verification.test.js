import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest';
import request from 'supertest';
import app from '../../src/app.js';
import { prisma } from '../../src/config/db.js';
import { resetDatabase } from '../helpers.js';

const person = { name: 'Alex', email: 'alex@example.com', password: 'Passw0rd-123', confirmPassword: 'Passw0rd-123' };
const post = (path, body) => request(app).post(`/api/auth/${path}`).send(body);
const login = (password = person.password) => post('login', { email: person.email, password });
let logged;
const links = () => logged.mock.calls.map((call) => String(call[0])).filter((line) => line.includes('/verify-email?token='));
const lastToken = () => /token=([a-f0-9]{64})/.exec(links().at(-1))[1];

beforeEach(async () => {
  await resetDatabase();
  logged = vi.spyOn(console, 'log').mockImplementation(() => {});
  await post('register', person);
});
afterEach(() => logged.mockRestore());
afterAll(async () => {
  await resetDatabase();
  await prisma.$disconnect();
});

describe('email verification', () => {
  it('blocks login until the emailed link is used, and the link works once', async () => {
    expect((await login()).status).toBe(403);
    expect((await login('wrong-password-1')).status).toBe(401);

    const token = lastToken();
    const row = await prisma.emailVerificationToken.findFirst();
    expect(row.tokenHash).not.toBe(token);

    expect((await post('verify-email', { token })).status).toBe(200);
    expect((await login()).status).toBe(200);
    expect((await post('verify-email', { token })).status).toBe(400);
  });

  it('refuses an expired link', async () => {
    await prisma.emailVerificationToken.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });
    expect((await post('verify-email', { token: lastToken() })).status).toBe(400);
  });

  it('resends at most once a minute and answers the same for unknown emails', async () => {
    const known = await post('resend-verification', { email: person.email });
    expect(links()).toHaveLength(1);

    await prisma.emailVerificationToken.updateMany({ data: { createdAt: new Date(Date.now() - 120_000) } });
    await post('resend-verification', { email: person.email });
    expect(links()).toHaveLength(2);

    const unknown = await post('resend-verification', { email: 'nobody@example.com' });
    expect(unknown.body).toEqual(known.body);
    expect(links()).toHaveLength(2);
  });

  it('counts a password reset as verification', async () => {
    await post('forgot-password', { email: person.email });
    const token = /reset-password\?token=([a-f0-9]{64})/.exec(logged.mock.calls.at(-1)[0])[1];
    await post('reset-password', { token, password: 'NewPassw0rd-1' });
    expect((await login('NewPassw0rd-1')).status).toBe(200);
  });
});
