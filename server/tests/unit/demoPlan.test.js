import { describe, it, expect } from 'vitest';
import { buildDemoPlan, countPlan, DEMO_PASSWORD } from '../../src/demo/demoPlan.js';
import { planSplits } from '../../src/utils/recurringPlan.js';
import { addDays, checkStartDate } from '../../src/utils/recurrence.js';
import { createRecurringSchema } from '../../src/validators/recurringValidators.js';
import { commentSchema } from '../../src/validators/commentValidators.js';
import { newPassword } from '../../src/validators/profileValidators.js';

const TODAY = '2026-12-24';
const plan = buildDemoPlan(TODAY);
const memberKeys = (group) => [group.owner, ...group.members.map((member) => member.user)];
const byKey = (group) => Object.fromEntries(group.expenses.map((expense) => [expense.key, expense]));

function netBalances(group) {
  const net = Object.fromEntries(memberKeys(group).map((key) => [key, 0]));
  const ids = memberKeys(group);

  const apply = (paidBy, amount, splits) => {
    net[paidBy] += amount;
    for (const split of splits) net[split.userId] -= split.amount;
  };

  for (const expense of group.expenses) {
    const result = planSplits({ memberIds: ids, paidById: expense.paidBy, participants: expense.participants.map((p) => ({ userId: p.user, value: p.value })), amount: expense.amount, splitType: expense.splitType });
    apply(expense.paidBy, expense.amount, result.splits);
  }
  for (const item of group.recurring) {
    const result = planSplits({ memberIds: ids, paidById: item.paidBy, participants: item.participants.map((p) => ({ userId: p.user, value: p.value })), amount: item.amount, splitType: item.splitType });
    apply(item.paidBy, item.amount, result.splits);
  }
  return net;
}

describe('the demo people', () => {
  it('have distinct lower-case emails, and a password that passes the real password rules', () => {
    const emails = plan.users.map((user) => user.email);
    expect(new Set(emails).size).toBe(emails.length);
    for (const email of emails) expect(email).toBe(email.toLowerCase());
    expect(newPassword.safeParse(DEMO_PASSWORD).success).toBe(true);
    expect(plan.password).toBe(DEMO_PASSWORD);
  });
});

describe('the demo groups', () => {
  it('only use people who exist and who belong to the group', () => {
    const known = new Set(plan.users.map((user) => user.key));
    for (const group of plan.groups) {
      const members = memberKeys(group);
      expect(new Set(members).size, group.name).toBe(members.length);
      for (const key of members) expect(known.has(key), key).toBe(true);
      for (const expense of group.expenses) {
        expect(members, expense.description).toContain(expense.paidBy);
        for (const person of expense.participants) expect(members, expense.description).toContain(person.user);
      }
      for (const item of group.recurring) {
        expect(members).toContain(item.by);
        expect(members).toContain(item.paidBy);
        for (const person of item.participants) expect(members).toContain(person.user);
      }
      for (const payment of group.settlements) {
        expect(members).toContain(payment.from);
        expect(members).toContain(payment.to);
        expect(payment.from).not.toBe(payment.to);
      }
      for (const comment of group.comments) {
        expect(members).toContain(comment.by);
        expect(group.expenses.map((expense) => expense.key)).toContain(comment.on);
      }
    }
  });

  it('give every expense a split the server’s own rules accept, adding up exactly', () => {
    for (const group of plan.groups) {
      for (const expense of group.expenses) {
        expect(expense.amount, expense.key).toBeGreaterThan(0);
        expect(expense.description.length).toBeLessThanOrEqual(100);
        expect((expense.notes ?? '').length).toBeLessThanOrEqual(500);
        const result = planSplits({ memberIds: memberKeys(group), paidById: expense.paidBy, participants: expense.participants.map((p) => ({ userId: p.user, value: p.value })), amount: expense.amount, splitType: expense.splitType });
        expect(result.errors, expense.key).toBeUndefined();
        expect(result.splits.reduce((sum, split) => sum + split.amount, 0), expense.key).toBe(expense.amount);
      }
    }
  });

  it('show off every split method, several categories, and more than one currency', () => {
    const expenses = plan.groups.flatMap((group) => group.expenses);
    expect(new Set(expenses.map((expense) => expense.splitType))).toEqual(new Set(['EQUAL', 'EXACT', 'PERCENTAGE', 'SHARES']));
    expect(new Set(expenses.map((expense) => expense.category)).size).toBeGreaterThanOrEqual(5);
    expect(new Set(plan.groups.map((group) => group.currency))).toEqual(new Set(['INR', 'EUR']));
  });

  it('include an awkward paisa, so the leftover rule is visible', () => {
    const snacks = byKey(plan.groups[0])['goa-snacks'];
    const result = planSplits({ memberIds: memberKeys(plan.groups[0]), paidById: 'kabir', participants: snacks.participants.map((p) => ({ userId: p.user })), amount: snacks.amount, splitType: 'EQUAL' });
    expect(result.splits.map((split) => [split.userId, split.amount])).toEqual([['aarav', 42517], ['kabir', 42517], ['meera', 42516]]);
  });
});

describe('the demo dates', () => {
  it('are all real dates, in the past, and measured from today', () => {
    const dates = plan.groups.flatMap((group) => [
      ...group.expenses.map((expense) => expense.date),
      ...group.settlements.map((payment) => payment.date),
      ...group.recurring.map((item) => item.startDate),
    ]);
    for (const date of dates) {
      expect(date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(date <= TODAY, date).toBe(true);
      expect(new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10)).toBe(date);
    }
    expect(buildDemoPlan('2030-06-15').groups[0].expenses[0].date).toBe(addDays('2030-06-15', -82));
  });

  it('keep each payment after the debts it settles, and within a half-year, so the charts have something to show', () => {
    for (const group of plan.groups) {
      const earliestExpense = group.expenses.map((expense) => expense.date).sort()[0];
      for (const payment of group.settlements) expect(payment.date >= earliestExpense, group.name).toBe(true);
      for (const expense of group.expenses) expect(expense.date >= addDays(TODAY, -183), expense.key).toBe(true);
    }
  });
});

describe('the demo recurring expenses', () => {
  it('pass the server’s own rules, including the limit on how far back they may start', () => {
    for (const group of plan.groups) {
      for (const item of group.recurring) {
        const request = {
          groupId: 'g1',
          description: item.description,
          amount: item.amount,
          paidById: 'u1',
          category: item.category,
          splitType: item.splitType,
          participants: item.participants.map((p) => ({ userId: `u-${p.user}` })),
          frequency: item.frequency,
          startDate: item.startDate,
          endDate: null,
        };
        expect(createRecurringSchema.safeParse(request).success, item.description).toBe(true);
        expect(checkStartDate(item.startDate, TODAY), item.description).toBeNull();
      }
    }
    expect(plan.groups.flatMap((group) => group.recurring).filter((item) => item.paused)).toHaveLength(1);
  });
});

describe('the demo payments', () => {
  it('never pay more than is owed at that moment, so the server will accept every one', () => {
    for (const group of plan.groups) {
      const net = netBalances(group);
      for (const payment of group.settlements) {
        const limit = Math.min(-net[payment.from], net[payment.to]);
        expect(payment.amount, `${group.name}: ${payment.from} to ${payment.to}`).toBeGreaterThan(0);
        expect(payment.amount, `${group.name}: ${payment.from} to ${payment.to}`).toBeLessThanOrEqual(limit);
        if (!payment.voided) {
          net[payment.from] += payment.amount;
          net[payment.to] -= payment.amount;
        }
      }
    }
  });

  it('leave real debts behind in the Goa trip, owed to Aarav, so the settlement plan has something to show', () => {
    const goa = plan.groups[0];
    const net = netBalances(goa);
    for (const payment of goa.settlements) {
      if (!payment.voided) {
        net[payment.from] += payment.amount;
        net[payment.to] -= payment.amount;
      }
    }
    expect(net).toEqual({ aarav: 955483, diya: -330000, kabir: -208967, meera: -416516 });
    expect(Object.values(net).reduce((a, b) => a + b, 0)).toBe(0);
  });

  it('include a cancelled payment in one group, and a trip that finishes almost settled in another', () => {
    expect(plan.groups.flatMap((group) => group.settlements).filter((payment) => payment.voided)).toHaveLength(1);
    const europe = plan.groups[2];
    const net = netBalances(europe);
    net.aarav += europe.settlements[0].amount;
    net.diya -= europe.settlements[0].amount;
    expect(net).toEqual({ aarav: -4755, diya: 4755 });
  });
});

describe('the demo comments and counts', () => {
  it('are all acceptable to the server', () => {
    for (const comment of plan.groups.flatMap((group) => group.comments)) expect(commentSchema.safeParse({ content: comment.text }).success).toBe(true);
  });

  it('are counted correctly', () => {
    expect(countPlan(plan)).toEqual({ users: 4, groups: 3, expenses: 16, recurring: 3, settlements: 7, comments: 5 });
  });
});