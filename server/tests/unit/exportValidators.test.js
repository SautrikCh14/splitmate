import { describe, it, expect } from 'vitest';
import { exportQuerySchema } from '../../src/validators/exportValidators.js';

describe('export filters', () => {
  it('accepts none, or a group and a date range', () => {
    expect(exportQuerySchema.safeParse({}).success).toBe(true);
    expect(exportQuerySchema.safeParse({ groupId: 'g1', from: '2026-01-01', to: '2026-12-31' }).success).toBe(true);
  });

  it('refuses bad dates and a backwards range', () => {
    for (const query of [{ from: '2026-13-01' }, { to: 'yesterday' }, { from: '2026-12-31', to: '2026-01-01' }]) {
      expect(exportQuerySchema.safeParse(query).success, JSON.stringify(query)).toBe(false);
    }
  });
});