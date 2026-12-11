import { describe, it, expect, vi, beforeEach } from 'vitest';

const db = { users: new Map(), memberships: [], groups: [], expenses: [], settlements: [] };

vi.mock('bcrypt', () => ({
  default: {
    hash: async (plain) => `hashed:${plain}`,
    compare: async (plain, hash) => hash === `hashed:${plain}`,
  },
}));

vi.mock('../../src/config/db.js', () => {
  const inIds = (condition, value) => (condition?.in ? condition.in.includes(value) : true);
  const prisma = {
    user: {
      findUnique: async ({ where }) => (db.users.has(where.id) ? { ...db.users.get(where.id) } : null),
      update: async ({ where, data, select }) => {
        const updated = { ...db.users.get(where.id), ...data };
        db.users.set(where.id, updated);
        if (!select) return updated;
        return Object.fromEntries(Object.keys(select).map((key) => [key, updated[key]]));
      },
    },
    groupMember: {
      findMany: async ({ where }) => db.memberships.filter((m) => m.userId === where.userId),
      deleteMany: async ({ where }) => {
        db.memberships = db.memberships.filter((m) => m.userId !== where.userId);
      },
    },
    group: { findMany: async ({ where }) => db.groups.filter((g) => inIds(where.id, g.id)) },
    expense: { findMany: async ({ where }) => db.expenses.filter((e) => inIds(where.groupId, e.groupId)) },
    settlement: { findMany: async ({ where }) => db.settlements.filter((s) => inIds(where.groupId, s.groupId)) },
    $transaction: async (operations) => Promise.all(operations),
  };
  return { prisma };
});

const { changePassword, deleteAccount, joinNames, updateProfile } = await import('../../src/services/profileService.js');

const member = (userId, name) => ({ userId, user: { name } });
const alex = { id: 'alex' };

beforeEach(() => {
  db.users = new Map([
    ['alex', { id: 'alex', name: 'Alex Sharma', email: 'alex@example.com', passwordHash: 'hashed:OldPassw0rd', preferredCurrency: 'INR', createdAt: new Date('2026-01-01'), deletedAt: null }],
    ['rahul', { id: 'rahul', name: 'Rahul Verma', email: 'rahul@example.com', passwordHash: 'hashed:Secret123', preferredCurrency: 'INR', createdAt: new Date('2026-01-02'), deletedAt: null }],
  ]);
  db.groups = [
    { id: 'g1', name: 'Goa Trip', currency: 'INR', members: [member('alex', 'Alex'), member('rahul', 'Rahul')] },
    { id: 'g2', name: 'Hostel', currency: 'INR', members: [member('alex', 'Alex'), member('rahul', 'Rahul')] },
  ];
  db.memberships = [
    { userId: 'alex', role: 'MEMBER', group: { id: 'g1', name: 'Goa Trip' } },
    { userId: 'alex', role: 'MEMBER', group: { id: 'g2', name: 'Hostel' } },
    { userId: 'rahul', role: 'OWNER', group: { id: 'g1', name: 'Goa Trip' } },
    { userId: 'rahul', role: 'OWNER', group: { id: 'g2', name: 'Hostel' } },
  ];
  db.expenses = [];
  db.settlements = [];
});

const expense = (groupId, paidById, amount, people) => ({
  groupId,
  paidById,
  amount,
  splits: people.map((userId) => ({ userId, amount: amount / people.length })),
});

describe('joining names', () => {
  it('reads naturally', () => {
    expect(joinNames(['A'])).toBe('“A”');
    expect(joinNames(['A', 'B'])).toBe('“A” and “B”');
    expect(joinNames(['A', 'B', 'C'])).toBe('“A”, “B” and “C”');
    expect(joinNames([])).toBe('');
  });
});

describe('updating the profile', () => {
  it('changes the name and currency, and returns only the public fields', async () => {
    const result = await updateProfile(alex, { name: 'Alex S', preferredCurrency: 'USD' });
    expect(result).toEqual({ id: 'alex', name: 'Alex S', email: 'alex@example.com', preferredCurrency: 'USD', createdAt: new Date('2026-01-01') });
    expect(db.users.get('alex')).toMatchObject({ name: 'Alex S', preferredCurrency: 'USD', passwordHash: 'hashed:OldPassw0rd' });
  });

  it('refuses a deleted or unknown account', async () => {
    db.users.get('alex').deletedAt = new Date();
    await expect(updateProfile(alex, { name: 'X', preferredCurrency: 'INR' })).rejects.toMatchObject({ status: 401 });
    await expect(updateProfile({ id: 'nobody' }, { name: 'X', preferredCurrency: 'INR' })).rejects.toMatchObject({ status: 401 });
  });
});

describe('changing the password', () => {
  it('stores a new hash when the current password is right', async () => {
    await changePassword(alex, { currentPassword: 'OldPassw0rd', newPassword: 'NewPassw0rd' });
    expect(db.users.get('alex').passwordHash).toBe('hashed:NewPassw0rd');
  });

  it('says 400, never 401, when the current password is wrong, and changes nothing', async () => {
    await expect(changePassword(alex, { currentPassword: 'nope', newPassword: 'NewPassw0rd' })).rejects.toMatchObject({
      status: 400,
      details: { currentPassword: 'That is not your current password' },
    });
    expect(db.users.get('alex').passwordHash).toBe('hashed:OldPassw0rd');
  });
});

describe('deleting the account', () => {
  beforeEach(() => {
    db.memberships = db.memberships.filter((m) => !(m.userId === 'rahul'));
    db.memberships.push(
      { userId: 'rahul', role: 'OWNER', group: { id: 'g1', name: 'Goa Trip' } },
      { userId: 'rahul', role: 'OWNER', group: { id: 'g2', name: 'Hostel' } }
    );
  });

  it('refuses a wrong password', async () => {
    await expect(deleteAccount(alex, { password: 'nope' })).rejects.toMatchObject({ status: 400, details: { password: 'That is not your password' } });
    expect(db.users.get('alex').deletedAt).toBeNull();
  });

  it('refuses while the person owns a group, naming them', async () => {
    await expect(deleteAccount({ id: 'rahul' }, { password: 'Secret123' })).rejects.toMatchObject({
      status: 409,
      message: expect.stringContaining('You own “Goa Trip” and “Hostel”'),
    });
  });

  it('refuses while any balance is unsettled, naming the groups', async () => {
    db.expenses = [expense('g1', 'rahul', 1000, ['alex', 'rahul'])];
    await expect(deleteAccount(alex, { password: 'OldPassw0rd' })).rejects.toMatchObject({
      status: 409,
      message: 'You still have an unsettled balance in “Goa Trip”. Settle up before deleting your account.',
    });
    expect(db.users.get('alex').deletedAt).toBeNull();
    expect(db.memberships.filter((m) => m.userId === 'alex')).toHaveLength(2);
  });

  it('anonymizes the account and removes the memberships, once everything is settled', async () => {
    db.expenses = [expense('g1', 'rahul', 1000, ['alex', 'rahul'])];
    db.settlements = [{ groupId: 'g1', paidById: 'alex', paidToId: 'rahul', amount: 500, status: 'COMPLETED' }];
    await deleteAccount(alex, { password: 'OldPassw0rd' });

    const user = db.users.get('alex');
    expect(user.name).toBe('Deleted user');
    expect(user.email).toBe('deleted-alex@deleted.invalid');
    expect(user.deletedAt).toBeInstanceOf(Date);
    expect(user.passwordHash).not.toBe('hashed:OldPassw0rd');
    expect(db.memberships.filter((m) => m.userId === 'alex')).toEqual([]);
    expect(db.users.get('rahul').name).toBe('Rahul Verma');
    expect(db.memberships.filter((m) => m.userId === 'rahul')).toHaveLength(2);
  });

  it('cannot be done twice', async () => {
    await deleteAccount(alex, { password: 'OldPassw0rd' });
    await expect(deleteAccount(alex, { password: 'OldPassw0rd' })).rejects.toMatchObject({ status: 401 });
  });
});