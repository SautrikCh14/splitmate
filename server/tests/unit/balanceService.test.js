import { describe, it, expect, vi, beforeEach } from 'vitest';


const db = { groups: [], expenses: [], settlements: [], memberships: [] };
const wanted = (condition, value) => (condition?.in ? condition.in.includes(value) : true);

vi.mock('../../src/config/db.js', () => ({
  prisma: {
    group: { findMany: async ({ where }) => db.groups.filter((g) => wanted(where.id, g.id)) },
    expense: { findMany: async ({ where }) => db.expenses.filter((e) => wanted(where.groupId, e.groupId)) },
    settlement: { findMany: async ({ where }) => db.settlements.filter((s) => wanted(where.groupId, s.groupId)) },
    groupMember: { findMany: async ({ where }) => db.memberships.filter((m) => m.userId === where.userId) },
  },
}));

const { getGroupBalances, getSimplifiedSettlements, getUserSummary, groupHasNoBalances, userHasOutstandingBalance } =
  await import('../../src/services/balanceService.js');

const member = (userId, name) => ({ userId, user: { name } });
const split = (userId, amount) => ({ userId, amount });

beforeEach(() => {
  db.groups = [
    { id: 'g1', name: 'Goa', currency: 'INR', members: [member('alex', 'Alex'), member('rahul', 'Rahul')] },
    { id: 'g2', name: 'Hostel', currency: 'USD', members: [member('alex', 'Alex'), member('karan', 'Karan')] },
  ];
  db.expenses = [
    { groupId: 'g1', paidById: 'alex', amount: 1000, splits: [split('alex', 500), split('rahul', 500)] },
    { groupId: 'g2', paidById: 'karan', amount: 400, splits: [split('alex', 200), split('karan', 200)] },
  ];
  db.settlements = [
    { groupId: 'g1', paidById: 'rahul', paidToId: 'alex', amount: 200, status: 'COMPLETED' },
    { groupId: 'g2', paidById: 'alex', paidToId: 'karan', amount: 50, status: 'COMPLETED' }, // belongs to the other group
  ];
  db.memberships = [
    { userId: 'alex', groupId: 'g1' },
    { userId: 'alex', groupId: 'g2' },
    { userId: 'rahul', groupId: 'g1' },
  ];
});

describe('balance service', () => {
  it('works out one group from its own expenses and payments only', async () => {
    const report = await getGroupBalances({ id: 'alex' }, 'g1');
    expect(report.members).toEqual([
      { userId: 'alex', name: 'Alex', balance: 300 }, // paid 1000, owes 500, was paid back 200
      { userId: 'rahul', name: 'Rahul', balance: -300 },
    ]);
    expect(report.currency).toBe('INR');
  });

  it('does not mix up the groups', async () => {
    expect((await getGroupBalances({ id: 'alex' }, 'g2')).myBalance).toBe(-150); // owed 200, paid back 50
  });

  it('gives a settlement plan with names', async () => {
    expect((await getSimplifiedSettlements('g1')).transfers).toEqual([
      { fromId: 'rahul', fromName: 'Rahul', toId: 'alex', toName: 'Alex', amount: 300 },
    ]);
  });

  it('summarises every group the person belongs to, per currency', async () => {
    const summary = await getUserSummary({ id: 'alex' });
    expect(summary.summaries).toEqual([
      { currency: 'INR', youOwe: 0, owedToYou: 300, net: 300, totalGroupExpenses: 1000 },
      { currency: 'USD', youOwe: 150, owedToYou: 0, net: -150, totalGroupExpenses: 400 },
    ]);
    expect(summary.groups.map((g) => g.name)).toEqual(['Goa', 'Hostel']);
  });

  it('only includes groups the person is in', async () => {
    const summary = await getUserSummary({ id: 'rahul' });
    expect(summary.groups).toEqual([{ groupId: 'g1', name: 'Goa', currency: 'INR', myBalance: -300 }]);
  });

  it('answers the questions behind leaving, removing and deleting', async () => {
    expect(await userHasOutstandingBalance('g1', 'rahul')).toBe(true);
    db.settlements.push({ groupId: 'g1', paidById: 'rahul', paidToId: 'alex', amount: 300, status: 'COMPLETED' });
    expect(await userHasOutstandingBalance('g1', 'rahul')).toBe(false);
    expect(await groupHasNoBalances('g1')).toBe(true);
    expect(await groupHasNoBalances('g2')).toBe(false);
  });

  it('says a missing group is not found', async () => {
    await expect(getGroupBalances({ id: 'alex' }, 'nope')).rejects.toMatchObject({ status: 404 });
  });
});