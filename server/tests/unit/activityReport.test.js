import { describe, it, expect } from 'vitest';
import { shapeActivities } from '../../src/utils/activityReport.js';

const users = new Map([['alex', 'Alex'], ['rahul', 'Rahul']]);
const groups = new Map([['g1', 'Goa Trip']]);
const row = (over = {}) => ({
  id: 'a1', groupId: 'g1', userId: 'alex', action: 'EXPENSE_ADDED', description: 'Beach shack dinner',
  metadata: { expenseId: 'e1' }, createdAt: new Date('2026-11-10T10:00:00Z'), ...over,
});

describe('shaping activity', () => {
  it('adds the actor’s name and the group’s name, and keeps the stored text exactly', () => {
    expect(shapeActivities([row()], { users, groups })).toEqual([
      {
        id: 'a1', action: 'EXPENSE_ADDED', description: 'Beach shack dinner', groupId: 'g1', groupName: 'Goa Trip',
        actor: { id: 'alex', name: 'Alex' }, metadata: { expenseId: 'e1' }, createdAt: new Date('2026-11-10T10:00:00Z'),
      },
    ]);
  });

  it('copes with people who are gone, events nobody caused, and missing metadata', () => {
    const [former, system, bare, orphan] = shapeActivities(
      [row({ userId: 'ghost' }), row({ userId: null }), row({ metadata: undefined }), row({ groupId: 'nope' })],
      { users, groups }
    );
    expect(former.actor).toEqual({ id: 'ghost', name: 'Former member' });
    expect(system.actor).toEqual({ id: null, name: 'System' });
    expect(bare.metadata).toBeNull();
    expect(orphan.groupName).toBe('Unknown group');
  });

  it('keeps the order it is given, and handles nothing', () => {
    expect(shapeActivities([row({ id: 'b' }), row({ id: 'a' })], { users, groups }).map((a) => a.id)).toEqual(['b', 'a']);
    expect(shapeActivities([], { users, groups })).toEqual([]);
  });
});