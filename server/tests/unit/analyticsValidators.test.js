import { describe, it, expect } from 'vitest';
import { analyticsQuerySchema } from '../../src/validators/analyticsValidators.js';

describe('analytics filters', () => {
  it('accepts no filters, or valid ones', () => {
    expect(analyticsQuerySchema.safeParse({}).success).toBe(true);
    expect(analyticsQuerySchema.safeParse({ groupId: 'g1', currency: 'INR', from: '2026-01-01', to: '2026-06-30' }).success).toBe(true);
  });

  it('refuses a bad currency, bad dates, and an end before the start', () => {
    for (const query of [{ currency: 'inr' }, { currency: 'RUPEES' }, { from: '2026-13-01' }, { to: '2026-02-30' }, { from: '2026-06-30', to: '2026-01-01' }]) {
      expect(analyticsQuerySchema.safeParse(query).success, JSON.stringify(query)).toBe(false);
    }
  });
});