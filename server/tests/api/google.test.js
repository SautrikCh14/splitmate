import { describe, it, expect, beforeEach, afterAll, vi } from 'vitest';
import request from 'supertest';

const verifyIdToken = vi.fn();
vi.mock('google-auth-library', () => ({
  OAuth2Client: class {
    verifyIdToken = (...args) => verifyIdToken(...args);
  },
}));

const { default: app } = await import('../../src/app.js');
const { prisma } = await import('../../src/config/db.js');
const { resetDatabase } = await import('../helpers.js');

const profile = { sub: 'g-1', email: 'alex@gmail.com', email_verified: true, name: 'Alex' };
const asGoogle = (changes) => verifyIdToken.mockResolvedValue({ getPayload: () => ({ ...profile, ...changes }) });
const signIn = () => request(app).post('/api/auth/google').send({ credential: 'token' });
const register = (email) =>
  request(app).post('/api/auth/register').send({ name: 'Alex', email, password: 'Passw0rd-123', confirmPassword: 'Passw0rd-123' });

beforeEach(async () => {
  await resetDatabase();
  vi.stubEnv('GOOGLE_CLIENT_ID', 'client-id');
  verifyIdToken.mockReset();
  asGoogle();
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await resetDatabase();
  await prisma.$disconnect();
});

describe('Google sign-in', () => {
  it('creates a verified account once and sets the login cookie', async () => {
    const first = await signIn();
    expect(first.status).toBe(200);
    expect(first.headers['set-cookie'][0]).toContain('splitmate_token');
    expect(verifyIdToken).toHaveBeenCalledWith({ idToken: 'token', audience: 'client-id' });
    await signIn();
    expect(await prisma.user.count()).toBe(1);
  });

  it('links an unverified account and drops the password set on it', async () => {
    await register(profile.email);
    const before = await prisma.user.findFirst();
    expect((await signIn()).status).toBe(200);
    const after = await prisma.user.findFirst();
    expect(after.id).toBe(before.id);
    expect(after.passwordHash).not.toBe(before.passwordHash);
    expect(after.emailVerifiedAt).not.toBeNull();
  });

  it('does not link an address Google is not authoritative for', async () => {
    await register('alex@example.com');
    asGoogle({ email: 'alex@example.com' });
    expect((await signIn()).status).toBe(409);
  });

  it('rejects a bad token or an unverified Google email', async () => {
    verifyIdToken.mockRejectedValue(new Error('bad signature'));
    expect((await signIn()).status).toBe(401);
    asGoogle({ email_verified: false });
    expect((await signIn()).status).toBe(401);
    expect(await prisma.user.count()).toBe(0);
  });
});
