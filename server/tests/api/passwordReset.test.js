import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest';
import bcrypt from 'bcrypt';
import request from 'supertest';
import app from '../../src/app.js';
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

async function makePerson(name = 'Alex') {
  const person = await createUser(app, name);
  await prisma.user.update({ where: { id: person.user.id }, data: { passwordHash: await bcrypt.hash(PASSWORD, 4) } });
  return person;
}

const ask = (email) => request(app).post('/api/auth/forgot-password').send({ email });
const reset = (token, password) => request(app).post('/api/auth/reset-password').send({ token, password });
const login = (person, password) => request(app).post('/api/auth/login').send({ email: person.user.email, password });
const lastToken = () => /token=([a-f0-9]{64})/.exec(logged.mock.calls.at(-1)?.[0] ?? '')?.[1];
const linksPrinted = () => logged.mock.calls.filter((call) => String(call[0]).includes('/reset-password?token=')).length;

describe('password reset', () => {
  it('gives the same answer for a known and an unknown email, and prints a link only for the known one', async () => {
    const alex = await makePerson();
    const known = await ask(alex.user.email);
    const unknown = await ask('nobody@example.com');

    expect(known.status).toBe(200);
    expect(unknown.status).toBe(200);
    expect(unknown.body).toEqual(known.body);
    expect(linksPrinted()).toBe(1);
  });

  it('stores only a hash of the token, which expires in about thirty minutes', async () => {
    const alex = await makePerson();
    await ask(alex.user.email);
    const token = lastToken();

    const rows = await prisma.passwordResetToken.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0].tokenHash).toMatch(/^[a-f0-9]{64}$/);
    expect(rows[0].tokenHash).not.toBe(token);
    const minutes = (rows[0].expiresAt.getTime() - Date.now()) / 60_000;
    expect(minutes).toBeGreaterThan(28);
    expect(minutes).toBeLessThanOrEqual(30);
  });

  it('changes the password with the link, once only', async () => {
    const alex = await makePerson();
    await ask(alex.user.email);
    const token = lastToken();

    expect((await reset(token, 'BrandNewPassw0rd')).status).toBe(200);
    expect((await login(alex, 'BrandNewPassw0rd')).status).toBe(200);
    expect((await login(alex, PASSWORD)).status).toBe(401);

    const again = await reset(token, 'YetAnotherPassw0rd');
    expect(again.status).toBe(400);
    expect(again.body.errors.token).toBeTruthy();
    expect((await login(alex, 'BrandNewPassw0rd')).status).toBe(200);
  });

  it('cancels the earlier link when a new one is asked for', async () => {
    const alex = await makePerson();
    await ask(alex.user.email);
    const first = lastToken();
    await ask(alex.user.email);
    const second = lastToken();

    expect((await reset(first, 'BrandNewPassw0rd')).status).toBe(400);
    expect((await reset(second, 'BrandNewPassw0rd')).status).toBe(200);
  });

  it('refuses an expired link', async () => {
    const alex = await makePerson();
    await ask(alex.user.email);
    const token = lastToken();
    await prisma.passwordResetToken.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });

    expect((await reset(token, 'BrandNewPassw0rd')).status).toBe(400);
    expect((await login(alex, PASSWORD)).status).toBe(200);
  });

  it('refuses bad input before touching anything', async () => {
    const alex = await makePerson();
    await ask(alex.user.email);
    const token = lastToken();

    expect((await reset('not-a-token', 'BrandNewPassw0rd')).status).toBe(400);
    expect((await reset('f'.repeat(64), 'BrandNewPassw0rd')).status).toBe(400);
    const weak = await reset(token, 'short');
    expect(weak.status).toBe(400);
    expect(weak.body.errors.password).toBeTruthy();
    expect((await request(app).post('/api/auth/reset-password').send({ token, password: 'BrandNewPassw0rd', email: alex.user.email })).status).toBe(400);
    expect((await ask('not an email')).status).toBe(400);
    expect((await login(alex, PASSWORD)).status).toBe(200);
  });

  it('does not work for an account that was deleted after the link was made', async () => {
    const alex = await makePerson();
    await ask(alex.user.email);
    const token = lastToken();
    await prisma.user.update({ where: { id: alex.user.id }, data: { deletedAt: new Date() } });

    expect((await reset(token, 'BrandNewPassw0rd')).status).toBe(400);
  });

  it('is switched off in production', async () => {
    const alex = await makePerson();
    const before = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      expect((await ask(alex.user.email)).status).toBe(404);
      expect((await reset('a'.repeat(64), 'BrandNewPassw0rd')).status).toBe(404);
    } finally {
      process.env.NODE_ENV = before;
    }
    expect(linksPrinted()).toBe(0);
    expect(await prisma.passwordResetToken.count()).toBe(0);
  });

  it('lets only one of two simultaneous uses of a link succeed', async () => {
    const alex = await makePerson();
    await ask(alex.user.email);
    const token = lastToken();

    const results = await Promise.all([reset(token, 'FirstPassw0rd1'), reset(token, 'SecondPassw0rd1')]);
    expect(results.map((res) => res.status).sort()).toEqual([200, 400]);
  });
});