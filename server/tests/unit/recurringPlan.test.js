import { describe, it, expect } from 'vitest';
import { orderByJoin, planGeneration, planSplits } from '../../src/utils/recurringPlan.js';

const members = ['alex', 'rahul', 'aman'];
const everyone = [{ userId: 'alex' }, { userId: 'rahul' }, { userId: 'aman' }];

describe('ordering by when people joined', () => {
  it('puts people in join order whatever order they were listed in', () => {
    expect(orderByJoin([{ userId: 'aman' }, { userId: 'alex' }], members).map((p) => p.userId)).toEqual(['alex', 'aman']);
  });
});

describe('planning a split', () => {
  const base = { memberIds: members, paidById: 'alex', participants: everyone, amount: 10000, splitType: 'EQUAL' };

  it('splits equally with the leftover paise to the earliest member', () => {
    expect(planSplits(base).splits.map((s) => [s.userId, s.amount])).toEqual([['alex', 3334], ['rahul', 3333], ['aman', 3333]]);
  });

  it('gives the leftover to whoever joined first, even if listed last', () => {
    const plan = planSplits({ ...base, participants: [{ userId: 'aman' }, { userId: 'alex' }], amount: 10001 });
    expect(plan.splits.map((s) => [s.userId, s.amount])).toEqual([['alex', 5001], ['aman', 5000]]);
  });

  it('handles percentage, shares and exact splits', () => {
    const percentage = planSplits({ ...base, splitType: 'PERCENTAGE', participants: everyone.map((p, i) => ({ ...p, value: [5000, 3000, 2000][i] })) });
    expect(percentage.splits.map((s) => [s.amount, s.percentage])).toEqual([[5000, 5000], [3000, 3000], [2000, 2000]]);
    const shares = planSplits({ ...base, splitType: 'SHARES', participants: everyone.map((p, i) => ({ ...p, value: [2, 1, 1][i] })) });
    expect(shares.splits.map((s) => [s.amount, s.shares])).toEqual([[5000, 2], [2500, 1], [2500, 1]]);
    const exact = planSplits({ ...base, splitType: 'EXACT', participants: everyone.map((p, i) => ({ ...p, value: [6000, 3000, 1000][i] })) });
    expect(exact.splits.map((s) => s.amount)).toEqual([6000, 3000, 1000]);
  });

  it('says what is wrong, field by field', () => {
    expect(planSplits({ ...base, paidById: 'eve' }).errors).toEqual({ paidById: 'The person who pays must be a member of the group' });
    expect(planSplits({ ...base, participants: [{ userId: 'eve' }] }).errors).toEqual({ participants: 'Everyone in the split must be a member of the group' });
    const exact = planSplits({ ...base, splitType: 'EXACT', participants: everyone.map((p) => ({ ...p, value: 100 })) });
    expect(exact.errors.split).toMatch(/short of the total/);
  });
});

describe('planning a generated expense', () => {
  const base = { memberIds: members, createdById: 'alex', paidById: 'rahul', participants: everyone, amount: 10000, splitType: 'EQUAL' };

  it('gives the splits when everything is still in order', () => {
    expect(planGeneration(base).splits).toHaveLength(3);
  });

  it('gives a plain reason when the person who set it up, the payer or someone in the split has left', () => {
    expect(planGeneration({ ...base, createdById: 'eve' }).reason).toBe('The person who set this up has left the group');
    expect(planGeneration({ ...base, paidById: 'eve' }).reason).toBe('The person who pays must be a member of the group');
    expect(planGeneration({ ...base, memberIds: ['alex', 'rahul'] }).reason).toBe('Everyone in the split must be a member of the group');
  });
});