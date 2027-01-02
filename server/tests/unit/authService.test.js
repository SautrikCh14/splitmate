import { describe, it, expect, vi, beforeEach } from 'vitest';

const db = { users: new Map(), seq: 1 };
const compared = [];

vi.mock('bcrypt', () => ({
  default: {
    hashSync: () => 'dummy-hash',
    hash: async (plain) => `hashed:${plain}`,
    compare: async (plain, hash) => {
      compared.push(hash);
      return hash === `hashed:${plain}`;
    },
  },
}));

vi.mock('../../src/services/verificationService.js', () => ({ issueVerification: async () => {} }));

vi.mock('../../src/config/db.js', () => ({
  prisma: {
    user: {
      create: async ({ data }) => {
        if ([...db.users.values()].some((u) => u.email === data.email)) throw Object.assign(new Error('unique'), { code: 'P2002' });
        const row = { id: `u${db.seq++}`, tokenVersion: 0, deletedAt: null, emailVerifiedAt: new Date(), avatar: null, preferredCurrency: 'INR', theme: 'SYSTEM', notificationPrefs: null, createdAt: new Date(), ...data };
        db.users.set(row.id, row);
        return { ...row };
      },
      findUnique: async ({ where }) => {
        const row = where.id ? db.users.get(where.id) : [...db.users.values()].find((u) => u.email === where.email);
        return row ? { ...row } : null;
      },
      update: async ({ where, data }) => {
        const row = db.users.get(where.id);
        for (const [key, value] of Object.entries(data)) row[key] = value && typeof value === 'object' && 'increment' in value ? row[key] + value.increment : value;
        return { ...row };
      },
    },
  },
}));

const { findActiveUserById, findSessionUser, loginUser, registerUser, signOutEverywhere, toPublicUser } = await import('../../src/services/authService.js');

beforeEach(() => {
  db.users = new Map();
  db.seq = 1;
  compared.length = 0;
});

describe('registering', () => {
  it('gives back the public details never the password hash', async () => {
    const result = await registerUser({ name: 'Alex', email: 'alex@example.com', password: 'OldPassw0rd' });
    expect(result.user).toMatchObject({ id: 'u1', name: 'Alex', email: 'alex@example.com' });
    expect(JSON.stringify(result.user)).not.toMatch(/hashed|passwordHash|tokenVersion/);
    expect(db.users.get('u1').passwordHash).toBe('hashed:OldPassw0rd');
  });

  it('says plainly when the email is already used', async () => {
    await registerUser({ name: 'Alex', email: 'alex@example.com', password: 'OldPassw0rd' });
    await expect(registerUser({ name: 'Other', email: 'alex@example.com', password: 'OldPassw0rd' })).rejects.toMatchObject({
      status: 409,
      details: { email: 'An account with this email already exists' },
    });
  });
});

describe('logging in', () => {
  it('works with the right password and reports the current session number', async () => {
    await registerUser({ name: 'Alex', email: 'alex@example.com', password: 'OldPassw0rd' });
    db.users.get('u1').tokenVersion = 4;
    const result = await loginUser({ email: 'alex@example.com', password: 'OldPassw0rd' });
    expect(result.tokenVersion).toBe(4);
    expect(result.user.id).toBe('u1');
  });

  it('gives the same error, and still does the slow password check, for an unknown email, a wrong password or a deleted account', async () => {
    await registerUser({ name: 'Alex', email: 'alex@example.com', password: 'OldPassw0rd' });
    await registerUser({ name: 'Gone', email: 'gone@example.com', password: 'OldPassw0rd' });
    db.users.get('u2').deletedAt = new Date();

    for (const attempt of [
      { email: 'nobody@example.com', password: 'OldPassw0rd' },
      { email: 'alex@example.com', password: 'WrongPassw0rd' },
      { email: 'gone@example.com', password: 'OldPassw0rd' },
    ]) {
      await expect(loginUser(attempt)).rejects.toMatchObject({ status: 401, message: 'Invalid email or password' });
    }
    expect(compared).toHaveLength(3);
    expect(compared[0]).toBe('dummy-hash');
  });
});

describe('sessions', () => {
  beforeEach(async () => {
    await registerUser({ name: 'Alex', email: 'alex@example.com', password: 'OldPassw0rd' });
  });

  it('accept a cookie only while its session number matches the account’s', async () => {
    expect((await findSessionUser('u1', 0)).id).toBe('u1');
    expect(await findSessionUser('u1', 1)).toBeNull();
    expect(await findSessionUser('u1', -1)).toBeNull();
    expect(await findSessionUser('nobody', 0)).toBeNull();
    db.users.get('u1').deletedAt = new Date();
    expect(await findSessionUser('u1', 0)).toBeNull();
  });

  it('never expose the session number or the password hash', async () => {
    const user = await findSessionUser('u1', 0);
    expect(Object.keys(user).sort()).toEqual(['avatar', 'createdAt', 'email', 'id', 'name', 'notificationPrefs', 'preferredCurrency', 'theme']);
    expect(Object.keys(toPublicUser(db.users.get('u1')))).not.toContain('tokenVersion');
  });

  it('are all ended at once by raising the number, and the old number then fails', async () => {
    await signOutEverywhere('u1');
    expect(db.users.get('u1').tokenVersion).toBe(1);
    expect(await findSessionUser('u1', 0)).toBeNull();
    expect((await findSessionUser('u1', 1)).id).toBe('u1');
    await signOutEverywhere('u1');
    expect(db.users.get('u1').tokenVersion).toBe(2);
  });

  it('still find an active account without caring about the number, for code that only needs the account', async () => {
    expect((await findActiveUserById('u1')).id).toBe('u1');
    db.users.get('u1').deletedAt = new Date();
    expect(await findActiveUserById('u1')).toBeNull();
  });
});