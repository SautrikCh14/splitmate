import { describe, it, expect, vi, beforeEach } from 'vitest';

const db = { groups: [], memberships: [], expenses: [] };

vi.mock('../../src/config/db.js', () => ({
  prisma: {
    groupMember: {
      findMany: async ({ where }) =>
        where.userId
          ? db.memberships.filter((m) => m.userId === where.userId).map((m) => ({ group: db.groups.find((g) => g.id === m.groupId) }))
          : db.memberships
              .filter((m) => where.groupId.in.includes(m.groupId))
              .map((m) => ({ userId: m.userId, user: { name: m.name } })),
    },
    expense: {
      findMany: async ({ where }) =>
        db.expenses.filter((e) => {
          if (!where.groupId.in.includes(e.groupId)) return false;
          if (where.date?.gte && e.date < where.date.gte) return false;
          if (where.date?.lte && e.date > where.date.lte) return false;
          return true;
        }),
    },
  },
}));

const { getAnalytics } = await import('../../src/services/analyticsService.js');

const expense = (groupId, paidById, amount, date, category = 'FOOD', splits = [{ userId: 'alex', amount }]) => ({
  groupId, paidById, amount, category, splits, date: new Date(`${date}T00:00:00.000Z`),
});
const alex = { id: 'alex', preferredCurrency: 'INR' };

beforeEach(() => {
  db.groups = [
    { id: 'g1', name: 'Goa', currency: 'INR' },
    { id: 'g2', name: 'Hostel', currency: 'INR' },
    { id: 'g3', name: 'US Trip', currency: 'USD' },
    { id: 'g4', name: 'Not mine', currency: 'INR' },
  ];
  db.memberships = [
    { userId: 'alex', groupId: 'g1', name: 'Alex' },
    { userId: 'alex', groupId: 'g2', name: 'Alex' },
    { userId: 'alex', groupId: 'g3', name: 'Alex' },
    { userId: 'rahul', groupId: 'g1', name: 'Rahul' },
    { userId: 'eve', groupId: 'g4', name: 'Eve' },
  ];
  db.expenses = [
    expense('g1', 'alex', 1000, '2026-10-05'),
    expense('g1', 'rahul', 600, '2026-11-02', 'TRAVEL', [{ userId: 'alex', amount: 300 }, { userId: 'rahul', amount: 300 }]),
    expense('g2', 'alex', 400, '2026-11-20'),
    expense('g3', 'alex', 2500, '2026-11-10', 'SHOPPING'),
    expense('g4', 'eve', 9999, '2026-11-11', 'OTHER', [{ userId: 'eve', amount: 9999 }]), // somebody else's group
  ];
});

describe('analytics service', () => {
  it('uses the preferred currency and every group in it, never another currency or another person’s group', async () => {
    const result = await getAnalytics(alex, {});
    expect(result.currency).toBe('INR');
    expect(result.currencies).toEqual(['INR', 'USD']);
    expect(result.totals).toEqual({ spent: 2000, yourShare: 1700, youPaid: 1400, expenseCount: 3 });
    expect(result.groups.map((g) => g.name).sort()).toEqual(['Goa', 'Hostel']);
  });

  it('can be switched to another currency', async () => {
    const result = await getAnalytics(alex, { currency: 'USD' });
    expect(result.currency).toBe('USD');
    expect(result.totals.spent).toBe(2500);
    expect(result.categories.map((c) => c.category)).toEqual(['SHOPPING']);
  });

  it('can be narrowed to one group, whose currency it takes', async () => {
    const result = await getAnalytics(alex, { groupId: 'g3' });
    expect(result).toMatchObject({ currency: 'USD', groupId: 'g3' });
    expect(result.totals.spent).toBe(2500);
  });

  it('says a group that is not yours does not exist', async () => {
    await expect(getAnalytics(alex, { groupId: 'g4' })).rejects.toMatchObject({ status: 404 });
    await expect(getAnalytics(alex, { groupId: 'nope' })).rejects.toMatchObject({ status: 404 });
  });

  it('filters by date, inclusive at both ends, and covers the requested months', async () => {
    const result = await getAnalytics(alex, { from: '2026-11-02', to: '2026-11-20' });
    expect(result.totals.spent).toBe(1000); // the 2 and 20 November expenses, not 5 October
    expect(result.monthly.map((m) => m.month)).toEqual(['2026-11']);
    expect(result.range).toEqual({ from: '2026-11-02', to: '2026-11-20' });
  });

  it('names people from the groups in scope', async () => {
    const result = await getAnalytics(alex, { groupId: 'g1' });
    expect(result.members.map((m) => [m.name, m.paid, m.share])).toEqual([['Alex', 1000, 1300], ['Rahul', 600, 300]]);
  });

  it('copes with someone who has no groups, or no groups in the chosen currency', async () => {
    const empty = await getAnalytics({ id: 'nobody', preferredCurrency: 'INR' }, {});
    expect(empty).toMatchObject({ currency: 'INR', currencies: [], totals: { spent: 0 }, monthly: [], categories: [], members: [] });
    const none = await getAnalytics(alex, { currency: 'EUR' });
    expect(none).toMatchObject({ currency: 'EUR', totals: { spent: 0 } });
  });

  it('falls back to the first currency when the preferred one is not in use', async () => {
    expect((await getAnalytics({ id: 'alex', preferredCurrency: 'EUR' }, {})).currency).toBe('INR');
  });
});