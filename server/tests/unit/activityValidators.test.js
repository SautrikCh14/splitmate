import { describe, it, expect } from 'vitest';
import { activityQuerySchema } from '../../src/validators/activityValidators.js';

describe('activity filters', () => {
  it('applies defaults and accepts valid filters', () => {
    expect(activityQuerySchema.parse({})).toEqual({ page: 1, pageSize: 20 });
    expect(activityQuerySchema.parse({ page: '3', pageSize: '50', groupId: 'g1' })).toEqual({ page: 3, pageSize: 50, groupId: 'g1' });
  });

  it('refuses bad ones', () => {
    for (const query of [{ page: '0' }, { page: 'x' }, { pageSize: '0' }, { pageSize: '51' }, { pageSize: '1.5' }]) {
      expect(activityQuerySchema.safeParse(query).success, JSON.stringify(query)).toBe(false);
    }
  });
});