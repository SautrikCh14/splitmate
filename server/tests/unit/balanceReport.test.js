import { describe, it, expect } from 'vitest';
import { groupIsSettled, shapeGroupBalances, shapeSimplifiedSettlements, shapeUserSummary, userHasBalance } from '../../src/utils/balanceReport.js';
import { computeSplits } from '../../src/utils/splitMath.js';

const equalExpense = (paidById, amount, people) => ({
  paidById,
  amount,
  splits: computeSplits({ total: amount, splitType: 'EQUAL', participants: people.map((userId) => ({ userId })) }),
});
const payment = (paidById, paidToId, amount, status = 'COMPLETED') => ({ paidById, paidToId, amount, status });

const members = [
  { userId: 'alex', name: 'Alex' },
  { userId: 'rahul', name: 'Rahul' },
  { userId: 'aman', name: 'Aman' },
];
const everyone = ['alex', 'rahul', 'aman'];

const goa = {
  id: 'g1',
  name: 'Goa Trip',
  currency: 'INR',
  members,
  expenses: [equalExpense('alex', 150000, everyone), equalExpense('rahul', 90000, everyone), equalExpense('aman', 60000, everyone)],
  settlements: [],
};

describe('group balances', () => {
  it('lists every member with their balance, in join order, and my own', () => {
    const report = shapeGroupBalances(goa, 'rahul');
    expect(report.members).toEqual([
      { userId: 'alex', name: 'Alex', balance: 50000 },
      { userId: 'rahul', name: 'Rahul', balance: -10000 },
      { userId: 'aman', name: 'Aman', balance: -40000 },
    ]);
    expect(report.myBalance).toBe(-10000);
    expect(report.settledUp).toBe(false);
  });

  it('says who owes me and whom I owe, with names', () => {
    const alex = shapeGroupBalances(goa, 'alex');
    expect(alex.owedToYou.sort((a, b) => a.amount - b.amount)).toEqual([
      { userId: 'rahul', name: 'Rahul', amount: 10000 },
      { userId: 'aman', name: 'Aman', amount: 40000 },
    ]);
    expect(alex.youOwe).toEqual([]);
    expect(shapeGroupBalances(goa, 'aman').youOwe).toEqual([{ userId: 'alex', name: 'Alex', amount: 40000 }]);
  });

  it('keeps the detailed pair-by-pair history too, which is not the same as the plan', () => {
    const { debts } = shapeGroupBalances(goa, 'alex');
    // Rahul really owes Alex 200 and Aman owes Alex 300, but Aman also owes Rahul 100 directly
    expect(debts).toEqual([
      { debtorId: 'aman', debtorName: 'Aman', creditorId: 'alex', creditorName: 'Alex', amount: 30000 },
      { debtorId: 'rahul', debtorName: 'Rahul', creditorId: 'alex', creditorName: 'Alex', amount: 20000 },
      { debtorId: 'aman', debtorName: 'Aman', creditorId: 'rahul', creditorName: 'Rahul', amount: 10000 },
    ]);
  });

  it('paying the plan clears the lists people act on', () => {
    const afterPlan = { ...goa, settlements: [payment('rahul', 'alex', 10000), payment('aman', 'alex', 40000)] };
    for (const id of ['alex', 'rahul', 'aman']) {
      const report = shapeGroupBalances(afterPlan, id);
      expect(report.owedToYou).toEqual([]);
      expect(report.youOwe).toEqual([]);
    }
  });

  it('is settled up when every balance is zero, including after payments', () => {
    const settled = { ...goa, settlements: [payment('rahul', 'alex', 10000), payment('aman', 'alex', 40000)] };
    const report = shapeGroupBalances(settled, 'alex');
    expect(report.settledUp).toBe(true);
    expect(report.members.every((m) => m.balance === 0)).toBe(true);
    expect(report.owedToYou).toEqual([]);
    expect(groupIsSettled(settled)).toBe(true);
    expect(groupIsSettled(goa)).toBe(false);
  });

  it('ignores cancelled payments', () => {
    const cancelled = { ...goa, settlements: [payment('rahul', 'alex', 10000, 'VOIDED')] };
    expect(shapeGroupBalances(cancelled, 'rahul').myBalance).toBe(-10000);
  });

  it('refuses a ledger whose books do not balance', () => {
    const broken = { ...goa, expenses: [{ paidById: 'alex', amount: 1000, splits: [] }] };
    expect(() => shapeGroupBalances(broken, 'alex')).toThrow(/instead of 0/);
  });

  it('calls someone who is no longer a member a "Former member"', () => {
    const ledger = { ...goa, members: members.filter((m) => m.userId !== 'aman') };
    const alex = shapeGroupBalances(ledger, 'alex');
    expect(alex.owedToYou.map((d) => d.name).sort()).toEqual(['Former member', 'Rahul']);
  });
});

describe('simplified settlements', () => {
  it('gives the fewest payments, with names, for the spec example', () => {
    expect(shapeSimplifiedSettlements(goa)).toEqual({
      currency: 'INR',
      settledUp: false,
      transfers: [
        { fromId: 'rahul', fromName: 'Rahul', toId: 'alex', toName: 'Alex', amount: 10000 },
        { fromId: 'aman', fromName: 'Aman', toId: 'alex', toName: 'Alex', amount: 40000 },
      ],
    });
  });

  it('has nothing to pay once everyone is settled', () => {
    const settled = { ...goa, settlements: [payment('rahul', 'alex', 10000), payment('aman', 'alex', 40000)] };
    expect(shapeSimplifiedSettlements(settled)).toMatchObject({ settledUp: true, transfers: [] });
  });
});

describe('rules for leaving, removing and deleting', () => {
  it('a person with any balance, in either direction, is not settled', () => {
    expect(userHasBalance(goa, 'alex')).toBe(true); // owed money
    expect(userHasBalance(goa, 'rahul')).toBe(true); // owes money
  });

  it('a person who paid only for themselves, or has paid back everything, is free to go', () => {
    const solo = { ...goa, expenses: [equalExpense('rahul', 5000, ['rahul'])], settlements: [] };
    expect(userHasBalance(solo, 'rahul')).toBe(false);
    const repaid = { ...goa, settlements: [payment('rahul', 'alex', 10000)] };
    expect(userHasBalance(repaid, 'rahul')).toBe(false);
    expect(userHasBalance(repaid, 'alex')).toBe(true); // Aman still owes Alex
  });

  it('a group with no activity is settled', () => {
    expect(groupIsSettled({ ...goa, expenses: [], settlements: [] })).toBe(true);
  });
});

describe('summary across groups', () => {
  const hostel = {
    id: 'g2',
    name: 'Hostel',
    currency: 'INR',
    members: [{ userId: 'alex', name: 'Alex' }, { userId: 'karan', name: 'Karan' }],
    expenses: [equalExpense('karan', 20000, ['alex', 'karan'])], // alex owes karan 10000
    settlements: [],
  };
  const trip = {
    id: 'g3',
    name: 'US Trip',
    currency: 'USD',
    members: [{ userId: 'alex', name: 'Alex' }, { userId: 'priya', name: 'Priya' }],
    expenses: [equalExpense('alex', 3000, ['alex', 'priya'])], // priya owes alex 1500
    settlements: [],
  };

  it('adds up what I owe and am owed, per currency, never across currencies', () => {
    const summary = shapeUserSummary([goa, hostel, trip], 'alex');
    expect(summary.summaries).toEqual([
      { currency: 'INR', youOwe: 10000, owedToYou: 50000, net: 40000, totalGroupExpenses: 300000 + 20000 },
      { currency: 'USD', youOwe: 0, owedToYou: 1500, net: 1500, totalGroupExpenses: 3000 },
    ]);
  });

  it('lists each group with my balance, and the people on each side with their group', () => {
    const summary = shapeUserSummary([goa, hostel, trip], 'alex');
    expect(summary.groups).toEqual([
      { groupId: 'g1', name: 'Goa Trip', currency: 'INR', myBalance: 50000 },
      { groupId: 'g2', name: 'Hostel', currency: 'INR', myBalance: -10000 },
      { groupId: 'g3', name: 'US Trip', currency: 'USD', myBalance: 1500 },
    ]);
    expect(summary.owedToYou.map((p) => [p.name, p.groupName, p.currency, p.amount])).toEqual([
      ['Aman', 'Goa Trip', 'INR', 40000],
      ['Rahul', 'Goa Trip', 'INR', 10000],
      ['Priya', 'US Trip', 'USD', 1500],
    ]);
    expect(summary.youOwe).toEqual([{ userId: 'karan', name: 'Karan', amount: 10000, groupId: 'g2', groupName: 'Hostel', currency: 'INR' }]);
  });

  it('keeps being owed in one group separate from owing in another', () => {
    const summary = shapeUserSummary([goa, hostel], 'alex');
    const inr = summary.summaries[0];
    expect(inr.youOwe).toBe(10000); // not netted against the 50000 owed in Goa
    expect(inr.owedToYou).toBe(50000);
    expect(inr.net).toBe(40000);
  });

  it('has an empty summary for someone with no groups', () => {
    expect(shapeUserSummary([], 'alex')).toEqual({ summaries: [], groups: [], owedToYou: [], youOwe: [] });
  });
});