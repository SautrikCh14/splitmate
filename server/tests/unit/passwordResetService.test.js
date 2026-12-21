import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const db = { users: new Map(), tokens: [], seq: 1 };
const lock = { chain: Promise.resolve() };

vi.mock('bcrypt', () => ({
  default: { hash: async (plain) => `hashed:${plain}`, compare: async (plain, hash) => hash === `hashed:${plain}` },
}));

vi.mock('../../src/config/db.js', () => {
  const matches = (row, where) =>
    Object.entries(where).every(([key, condition]) => {
      if (condition && typeof condition === 'object' && !(condition instanceof Date)) {
        if ('gt' in condition) return row[key] > condition.gt;
        if ('not' in condition) return row[key] !== condition.not;
      }
      return row[key] === condition;
    });
  const prisma = {
    $transaction: async (work) => {
      if (Array.isArray(work)) return Promise.all(work);
      const run = lock.chain.then(() => work(prisma));
      lock.chain = run.catch(() => {});
      return run;
    },
    user: {
      findUnique: async ({ where }) => [...db.users.values()].find((u) => Object.entries(where).every(([k, v]) => u[k] === v)) ?? null,
      update: async ({ where, data }) => {
        const row = { ...db.users.get(where.id), ...data };
        db.users.set(where.id, row);
        return row;
      },
    },
    passwordResetToken: {
      findUnique: async ({ where }) => db.tokens.find((t) => t.tokenHash === where.tokenHash) ?? null,
      create: async ({ data }) => {
        const row = { id: `t${db.seq++}`, usedAt: null, createdAt: new Date(), ...data };
        db.tokens.push(row);
        return row;
      },
      deleteMany: async ({ where }) => {
        const before = db.tokens.length;
        db.tokens = db.tokens.filter((t) => !matches(t, where));
        return { count: before - db.tokens.length };
      },
      updateMany: async ({ where, data }) => {
        const rows = db.tokens.filter((t) => matches(t, where));
        for (const row of rows) Object.assign(row, data);
        return { count: rows.length };
      },
    },
  };
  return { prisma };
});

const { requestReset, resetPassword } = await import('../../src/services/passwordResetService.js');
const { hashToken } = await import('../../src/utils/resetToken.js');

const NOW = new Date('2026-12-10T10:00:00Z');
let logged;

function lastToken() {
  const match = /token=([a-f0-9]{64})/.exec(logged.mock.calls.at(-1)?.[0] ?? '');
  return match?.[1];
}

beforeEach(() => {
  db.users = new Map([
    ['alex', { id: 'alex', email: 'alex@example.com', passwordHash: 'hashed:OldPassw0rd', deletedAt: null }],
    ['gone', { id: 'gone', email: 'gone@example.com', passwordHash: 'x', deletedAt: new Date() }],
  ]);
  db.tokens = [];
  db.seq = 1;
  lock.chain = Promise.resolve();
  logged = vi.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => logged.mockRestore());

describe('asking for a link', () => {
  it('stores only a hash of the token, with a thirty-minute expiry, and prints the link', async () => {
    await requestReset('alex@example.com', NOW);
    const token = lastToken();
    expect(token).toMatch(/^[a-f0-9]{64}$/);
    expect(logged.mock.calls[0][0]).toContain('alex@example.com');
    expect(logged.mock.calls[0][0]).toContain(`http://localhost:5173/reset-password?token=${token}`);

    expect(db.tokens).toHaveLength(1);
    expect(db.tokens[0]).toMatchObject({ userId: 'alex', tokenHash: hashToken(token) });
    expect(JSON.stringify(db.tokens)).not.toContain(token);
    expect(db.tokens[0].expiresAt.toISOString()).toBe('2026-12-10T10:30:00.000Z');
  });

  it('does nothing, and says nothing, for an unknown or deleted account', async () => {
    await requestReset('nobody@example.com', NOW);
    await requestReset('gone@example.com', NOW);
    expect(db.tokens).toEqual([]);
    expect(logged).not.toHaveBeenCalled();
  });

  it('cancels the earlier link when a new one is asked for', async () => {
    await requestReset('alex@example.com', NOW);
    const first = lastToken();
    await requestReset('alex@example.com', NOW);
    const second = lastToken();
    expect(first).not.toBe(second);
    expect(db.tokens).toHaveLength(1);
    await expect(resetPassword({ token: first, password: 'NewPassw0rd' }, NOW)).rejects.toMatchObject({ status: 400 });
    await resetPassword({ token: second, password: 'NewPassw0rd' }, NOW);
  });

  it('uses the address from the environment when there is one', async () => {
    process.env.CLIENT_URL = 'https://splitmate.example/';
    await requestReset('alex@example.com', NOW);
    expect(logged.mock.calls[0][0]).toContain('https://splitmate.example/reset-password?token=');
    delete process.env.CLIENT_URL;
  });
});

describe('using a link', () => {
  async function link() {
    await requestReset('alex@example.com', NOW);
    return lastToken();
  }

  it('changes the password and uses the token up', async () => {
    const token = await link();
    await resetPassword({ token, password: 'NewPassw0rd' }, NOW);
    expect(db.users.get('alex').passwordHash).toBe('hashed:NewPassw0rd');
    expect(db.tokens[0].usedAt).toEqual(NOW);
    await expect(resetPassword({ token, password: 'AnotherPassw0rd' }, NOW)).rejects.toMatchObject({ status: 400, message: 'This reset link is invalid or has expired' });
    expect(db.users.get('alex').passwordHash).toBe('hashed:NewPassw0rd');
  });

  it('refuses an expired link, exactly at and after the expiry', async () => {
    const token = await link();
    const expiry = new Date('2026-12-10T10:30:00Z');
    await expect(resetPassword({ token, password: 'NewPassw0rd' }, expiry)).rejects.toMatchObject({ status: 400 });
    await expect(resetPassword({ token, password: 'NewPassw0rd' }, new Date('2026-12-10T11:00:00Z'))).rejects.toMatchObject({ status: 400 });
    await resetPassword({ token, password: 'NewPassw0rd' }, new Date('2026-12-10T10:29:59Z'));
  });

  it('refuses a token that was never issued, with the same error', async () => {
    await link();
    const error = await resetPassword({ token: 'f'.repeat(64), password: 'NewPassw0rd' }, NOW).catch((e) => e);
    expect(error).toMatchObject({ status: 400, details: { token: 'This reset link is invalid or has expired' } });
    expect(db.users.get('alex').passwordHash).toBe('hashed:OldPassw0rd');
  });

  it('refuses the link of an account that has since been deleted', async () => {
    const token = await link();
    db.users.get('alex').deletedAt = new Date();
    await expect(resetPassword({ token, password: 'NewPassw0rd' }, NOW)).rejects.toMatchObject({ status: 400 });
  });

  it('also removes any other link left over for the same account', async () => {
    const token = await link();
    db.tokens.push({ id: 'leftover', userId: 'alex', tokenHash: hashToken('f'.repeat(64)), expiresAt: new Date('2027-01-01'), usedAt: null });
    db.tokens.push({ id: 'someone-else', userId: 'gone', tokenHash: hashToken('e'.repeat(64)), expiresAt: new Date('2027-01-01'), usedAt: null });
    await resetPassword({ token, password: 'NewPassw0rd' }, NOW);
    expect(db.tokens.map((t) => t.id).sort()).toEqual(['someone-else', 't1']);
  });

  it('lets only one of two simultaneous uses succeed', async () => {
    const token = await link();
    const results = await Promise.allSettled([
      resetPassword({ token, password: 'FirstPassw0rd' }, NOW),
      resetPassword({ token, password: 'SecondPassw0rd' }, NOW),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(['hashed:FirstPassw0rd', 'hashed:SecondPassw0rd']).toContain(db.users.get('alex').passwordHash);
  });
});