import { describe, it, expect } from 'vitest';
import { createSettlementSchema, listSettlementsSchema } from '../../src/validators/settlementValidators.js';

const valid = { groupId: 'g1', paidById: 'u1', paidToId: 'u2', amount: 10000, date: '2026-11-10' };
const parse = (override) => createSettlementSchema.safeParse({ ...valid, ...override });
const field = (result) => result.error.issues.map((issue) => issue.path.join('.'));

describe('payment request validation', () => {
  it('accepts a valid payment, defaulting to cash and turning blank notes into null', () => {
    const result = parse({ notes: '   ' });
    expect(result.success).toBe(true);
    expect(result.data).toMatchObject({ paymentMethod: 'CASH', notes: null });
  });

  it('accepts every payment method and trims notes', () => {
    for (const paymentMethod of ['CASH', 'UPI', 'BANK_TRANSFER', 'OTHER']) expect(parse({ paymentMethod }).success).toBe(true);
    expect(parse({ notes: '  paid by UPI  ' }).data.notes).toBe('paid by UPI');
  });

  it('refuses paying yourself', () => {
    const result = parse({ paidToId: 'u1' });
    expect(result.success).toBe(false);
    expect(field(result)).toEqual(['paidToId']);
  });

  it('refuses bad amounts', () => {
    for (const amount of [0, -5, 1.5, 1_000_000_001, '100', null, undefined, NaN]) {
      const result = parse({ amount });
      expect(result.success, String(amount)).toBe(false);
      expect(field(result)).toContain('amount');
    }
  });

  it('refuses bad dates, methods and over-long notes', () => {
    for (const date of ['2026-02-30', '10/11/2026', '1999-12-31', '']) expect(field(parse({ date }))).toContain('date');
    expect(field(parse({ paymentMethod: 'CHEQUE' }))).toContain('paymentMethod');
    expect(field(parse({ notes: 'x'.repeat(301) }))).toContain('notes');
  });

  it('needs the group and both people', () => {
    for (const key of ['groupId', 'paidById', 'paidToId']) expect(field(parse({ [key]: undefined }))).toContain(key);
  });
});

describe('payment list filters', () => {
  it('applies defaults, and accepts valid filters', () => {
    expect(listSettlementsSchema.parse({})).toMatchObject({ page: 1, pageSize: 20 });
    expect(listSettlementsSchema.safeParse({ page: '2', pageSize: '10', status: 'VOIDED', from: '2026-11-01', to: '2026-11-30' }).success).toBe(true);
  });

  it('refuses bad ones', () => {
    for (const query of [{ page: '0' }, { pageSize: '101' }, { status: 'DONE' }, { from: '2026-13-01' }, { from: '2026-11-10', to: '2026-11-01' }]) {
      expect(listSettlementsSchema.safeParse(query).success, JSON.stringify(query)).toBe(false);
    }
  });
});