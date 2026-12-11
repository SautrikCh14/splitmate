import { describe, it, expect, vi, beforeEach } from 'vitest';

// An in-memory stand-in for the database, answering only the queries the service makes.
const db = { memberships: [], activities: [], users: [] };

vi.mock('../../src/config/db.js', () => ({
  prisma: {
    groupMember: {
      findMany: async ({ where }) => db.memberships.filter((m) => m.userId === where.userId).map((m) => ({ group: m.group })),
    },
    activity: {
      count: async ({ where }) => db.activities.filter((a) => where.groupId.in.includes(a.groupId)).length,
      findMany: async ({ where, skip, take }) =>
        db.activities
          .filter((a) => where.groupId.in.includes(a.groupId))
          .sort((a, b) => b.createdAt - a.createdAt || a.id.localeCompare(b.id))
          .slice(skip, skip + take),
    },
    user: { findMany: async ({ where }) => db.users.filter((u) => where.id.in.includes(u.id)) },
  },
}));

const { listActivity } = await import('../../src/services/activityService.js');

const at = (minutes) => new Date(Date.UTC(2026, 10, 10, 10, minutes));
const event = (id, groupId, userId, minutes, action = 'EXPENSE_ADDED') => ({
  id, groupId, userId, action, description: `Event ${id}`, metadata: null, createdAt: at(minutes),
});
const alex = { id: 'alex' };
const query = (over = {}) => ({ page: 1, pageSize: 20, ...over });

beforeEach(() => {
  db.memberships = [
    { userId: 'alex', group: { id: 'g1', name: 'Goa' } },
    { userId: 'alex', group: { id: 'g2', name: 'Hostel' } },
    { userId: 'eve', group: { id: 'g3', name: 'Private' } },
  ];
  db.users = [{ id: 'alex', name: 'Alex' }, { id: 'rahul', name: 'Rahul' }, { id: 'eve', name: 'Eve' }];
  db.activities = [
    event('a1', 'g1', 'alex', 1),
    event('a2', 'g1', 'rahul', 5),
    event('a3', 'g2', 'alex', 3),
    event('a4', 'g3', 'eve', 9), // somebody else's group
  ];
});

describe('activity service', () => {
  it('shows only the caller’s groups, newest first, with names', async () => {
    const result = await listActivity(alex, query());
    expect(result.activities.map((a) => a.id)).toEqual(['a2', 'a3', 'a1']);
    expect(result.activities[0]).toMatchObject({ groupName: 'Goa', actor: { id: 'rahul', name: 'Rahul' } });
    expect(result.pagination).toEqual({ page: 1, pageSize: 20, total: 3, totalPages: 1 });
  });

  it('can be narrowed to one group', async () => {
    const result = await listActivity(alex, query({ groupId: 'g2' }));
    expect(result.activities.map((a) => a.id)).toEqual(['a3']);
  });

  it('says another person’s group, or a missing one, does not exist', async () => {
    await expect(listActivity(alex, query({ groupId: 'g3' }))).rejects.toMatchObject({ status: 404 });
    await expect(listActivity(alex, query({ groupId: 'nope' }))).rejects.toMatchObject({ status: 404 });
  });

  it('pages through the results', async () => {
    const first = await listActivity(alex, query({ pageSize: 2 }));
    expect(first.activities.map((a) => a.id)).toEqual(['a2', 'a3']);
    expect(first.pagination).toEqual({ page: 1, pageSize: 2, total: 3, totalPages: 2 });
    const second = await listActivity(alex, query({ pageSize: 2, page: 2 }));
    expect(second.activities.map((a) => a.id)).toEqual(['a1']);
    expect((await listActivity(alex, query({ pageSize: 2, page: 9 }))).activities).toEqual([]);
  });

  it('is empty for someone with no groups', async () => {
    const result = await listActivity({ id: 'nobody' }, query());
    expect(result).toEqual({ activities: [], pagination: { page: 1, pageSize: 20, total: 0, totalPages: 1 } });
  });

  it('breaks ties by id, so the order never changes between requests', async () => {
    db.activities = [event('b', 'g1', 'alex', 5), event('a', 'g1', 'alex', 5)];
    expect((await listActivity(alex, query())).activities.map((a) => a.id)).toEqual(['a', 'b']);
  });
});