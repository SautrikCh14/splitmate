import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import app from '../../src/app.js';
import { env } from '../../src/config/env.js';
import { prisma } from '../../src/config/db.js';
import { resetDatabase, createUser } from '../helpers.js';

const PASSWORD = 'OldPassw0rd1';
let logged;

beforeEach(async () => {
  await resetDatabase();
  logged = vi.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => logged.mockRestore());

afterAll(async () => {
  await resetDatabase();
  await prisma.$disconnect();
});

async function makePerson() {
  const person = await createUser(app, 'Alex');
  await prisma.user.update({ where: { id: person.user.id }, data: { passwordHash: await bcrypt.hash(PASSWORD, 4) } });
  return person;
}

async function signIn(person, { remember = false, password = PASSWORD } = {}) {
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/login').send({ email: person.user.email, password, remember });
  expect(res.status).toBe(200);
  return { agent, res };
}

const versionOf = async (person) => (await prisma.user.findUnique({ where: { id: person.user.id } })).tokenVersion;
const sessionCookie = (res) => (res.headers['set-cookie'] ?? []).find((value) => value.startsWith('splitmate_token=')) ?? '';
const changePassword = (agent, currentPassword, newPassword) => agent.put('/api/profile/password').send({ currentPassword, newPassword });

describe('signing out of other devices', () => {
  it('happens when the password is changed, and the device used stays signed in', async () => {
    const alex = await makePerson();
    const phone = await signIn(alex);
    const laptop = await signIn(alex);
    expect((await phone.agent.get('/api/auth/me')).status).toBe(200);
    expect((await laptop.agent.get('/api/auth/me')).status).toBe(200);

    expect((await changePassword(phone.agent, PASSWORD, 'BrandNewPassw0rd')).status).toBe(200);

    expect((await laptop.agent.get('/api/auth/me')).status).toBe(401);
    expect((await phone.agent.get('/api/auth/me')).status).toBe(200);
    expect(await versionOf(alex)).toBe(1);
    await signIn(alex, { password: 'BrandNewPassw0rd' });
  });

  it('does not happen when the current password was wrong', async () => {
    const alex = await makePerson();
    const phone = await signIn(alex);
    const laptop = await signIn(alex);

    expect((await changePassword(phone.agent, 'WrongPassw0rd1', 'BrandNewPassw0rd')).status).toBe(400);

    expect((await laptop.agent.get('/api/auth/me')).status).toBe(200);
    expect(await versionOf(alex)).toBe(0);
  });

  it('happens for every device when the password is reset with a link', async () => {
    const alex = await makePerson();
    const phone = await signIn(alex);
    const laptop = await signIn(alex);

    await request(app).post('/api/auth/forgot-password').send({ email: alex.user.email });
    const token = /token=([a-f0-9]{64})/.exec(logged.mock.calls.at(-1)?.[0] ?? '')?.[1];
    expect((await request(app).post('/api/auth/reset-password').send({ token, password: 'BrandNewPassw0rd' })).status).toBe(200);

    expect((await phone.agent.get('/api/auth/me')).status).toBe(401);
    expect((await laptop.agent.get('/api/auth/me')).status).toBe(401);
    expect(await versionOf(alex)).toBe(1);
  });

  it('can be done on purpose with "log out everywhere"', async () => {
    const alex = await makePerson();
    const phone = await signIn(alex);
    const laptop = await signIn(alex);

    const res = await phone.agent.post('/api/auth/logout-all');
    expect(res.status).toBe(200);
    expect(sessionCookie(res)).toMatch(/splitmate_token=;/);

    expect((await phone.agent.get('/api/auth/me')).status).toBe(401);
    expect((await laptop.agent.get('/api/auth/me')).status).toBe(401);
    expect(await versionOf(alex)).toBe(1);
    expect((await request(app).post('/api/auth/logout-all')).status).toBe(401);
    await signIn(alex);
  });
});

describe('older and wrong cookies', () => {
  it('a cookie made before session numbers existed still works until the number changes', async () => {
    const alex = await makePerson();
    const old = jwt.sign({}, env.JWT_SECRET, { subject: alex.user.id, algorithm: 'HS256', expiresIn: '1d' });
    expect((await request(app).get('/api/auth/me').set('Cookie', `splitmate_token=${old}`)).status).toBe(200);

    await prisma.user.update({ where: { id: alex.user.id }, data: { tokenVersion: 1 } });
    expect((await request(app).get('/api/auth/me').set('Cookie', `splitmate_token=${old}`)).status).toBe(401);
  });

  it('a cookie with the wrong session number is refused, even though it is properly signed', async () => {
    const alex = await makePerson();
    const forVersion = (tv) => jwt.sign({ tv }, env.JWT_SECRET, { subject: alex.user.id, algorithm: 'HS256', expiresIn: '1d' });

    expect((await request(app).get('/api/auth/me').set('Cookie', `splitmate_token=${forVersion(0)}`)).status).toBe(200);
    for (const tv of [1, 5, -1]) {
      expect((await request(app).get('/api/auth/me').set('Cookie', `splitmate_token=${forVersion(tv)}`)).status, String(tv)).toBe(401);
    }
  });
});

describe('the cookie itself', () => {
  it('keeps “remember me” after a password change, and stays a browser-session cookie otherwise', async () => {
    const alex = await makePerson();

    const plain = await signIn(alex);
    const first = await changePassword(plain.agent, PASSWORD, 'SecondPassw0rd1');
    expect(sessionCookie(first)).not.toMatch(/Max-Age|Expires/i);

    const remembered = await signIn(alex, { remember: true, password: 'SecondPassw0rd1' });
    const second = await changePassword(remembered.agent, 'SecondPassw0rd1', 'ThirdPassw0rd1');
    expect(sessionCookie(second)).toMatch(/Max-Age=2592000/i);
  });

  it('is hidden from scripts, not sent on cross-site posts, and available on every page', async () => {
    const alex = await makePerson();
    const { res } = await signIn(alex);
    const cookie = sessionCookie(res);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
    expect(cookie).toMatch(/Path=\//i);
  });
});