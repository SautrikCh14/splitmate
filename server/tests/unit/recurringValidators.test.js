import { describe, it, expect } from 'vitest';
import { createRecurringSchema, updateRecurringSchema } from '../../src/validators/recurringValidators.js';

const valid = {
  groupId: 'g1',
  description: ' Rent ',
  amount: 10000,
  paidById: 'u1',
  splitType: 'EQUAL',
  participants: [{ userId: 'u1' }, { userId: 'u2' }],
  frequency: 'MONTHLY',
  startDate: '2026-12-01',
};
const create = (over) => createRecurringSchema.safeParse({ ...valid, ...over });
const fields = (result) => result.error.issues.map((issue) => issue.path.join('.'));

describe('creating a recurring expense', () => {
  it('accepts a valid one, trimming the description and defaulting the category', () => {
    const result = create({});
    expect(result.success).toBe(true);
    expect(result.data).toMatchObject({ description: 'Rent', category: 'OTHER' });
  });

  it('accepts every frequency, an end date on or after the start, and a null end date', () => {
    for (const frequency of ['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY']) expect(create({ frequency }).success).toBe(true);
    expect(create({ endDate: '2026-12-01' }).success).toBe(true);
    expect(create({ endDate: null }).success).toBe(true);
  });

  it('refuses bad values', () => {
    expect(fields(create({ frequency: 'HOURLY' }))).toContain('frequency');
    expect(fields(create({ endDate: '2026-11-30' }))).toContain('endDate');
    expect(fields(create({ amount: 0 }))).toContain('amount');
    expect(fields(create({ amount: 1.5 }))).toContain('amount');
    expect(fields(create({ startDate: '2026-02-30' }))).toContain('startDate');
    expect(fields(create({ participants: [] }))).toContain('participants');
    expect(fields(create({ description: '' }))).toContain('description');
    expect(create({ groupId: undefined }).success).toBe(false);
  });

  it('refuses extra fields, so nobody can choose the creator or the next date', () => {
    expect(create({ createdById: 'someone' }).success).toBe(false);
    expect(create({ nextDueDate: '2026-12-01' }).success).toBe(false);
  });
});

describe('updating one', () => {
  const { groupId, startDate, ...rest } = valid;
  const update = (over) => updateRecurringSchema.safeParse({ ...rest, nextDueDate: '2026-12-01', ...over });

  it('accepts a full update, and refuses a group change or a missing next date', () => {
    expect(groupId).toBe('g1');
    expect(startDate).toBe('2026-12-01');
    expect(update({}).success).toBe(true);
    expect(update({ groupId: 'g2' }).success).toBe(false);
    expect(update({ nextDueDate: undefined }).success).toBe(false);
    expect(fields(update({ endDate: '2026-11-01' }))).toContain('endDate');
  });
});