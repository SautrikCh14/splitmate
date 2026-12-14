import { describe, it, expect, vi, beforeEach } from 'vitest';

const db = { expenses: [], memberships: [], comments: [], users: new Map(), nextId: 1, clock: 0 };

vi.mock('../../src/config/db.js', () => {
  const withUser = (row) => ({ ...row, user: db.users.get(row.userId) });
  const prisma = {
    expense: { findUnique: async ({ where }) => db.expenses.find((e) => e.id === where.id) ?? null },
    groupMember: {
      findUnique: async ({ where }) =>
        db.memberships.find((m) => m.userId === where.userId_groupId.userId && m.groupId === where.userId_groupId.groupId) ?? null,
    },
    expenseComment: {
      findMany: async ({ where, take, orderBy }) => {
        const direction = orderBy[0].createdAt === 'desc' ? -1 : 1;
        return db.comments
          .filter((c) => c.expenseId === where.expenseId)
          .sort((a, b) => direction * (a.createdAt - b.createdAt) || a.id.localeCompare(b.id))
          .slice(0, take)
          .map(withUser);
      },
      findUnique: async ({ where }) => {
        const row = db.comments.find((c) => c.id === where.id);
        if (!row) return null;
        return { ...withUser(row), expense: { groupId: db.expenses.find((e) => e.id === row.expenseId).groupId } };
      },
      create: async ({ data }) => {
        db.clock += 1000;
        const row = { id: `c${db.nextId++}`, ...data, createdAt: new Date(db.clock), updatedAt: new Date(db.clock) };
        db.comments.push(row);
        return withUser(row);
      },
      update: async ({ where, data }) => {
        const row = db.comments.find((c) => c.id === where.id);
        Object.assign(row, data, { updatedAt: new Date(row.createdAt.getTime() + 60_000) });
        return withUser(row);
      },
      delete: async ({ where }) => {
        db.comments = db.comments.filter((c) => c.id !== where.id);
      },
    },
  };
  return { prisma };
});

const { addComment, deleteComment, editComment, listComments } = await import('../../src/services/commentService.js');

const alex = { id: 'alex' };
const rahul = { id: 'rahul' };
const aman = { id: 'aman' };
const eve = { id: 'eve' };

beforeEach(() => {
  db.nextId = 1;
  db.clock = 0;
  db.expenses = [{ id: 'e1', groupId: 'g1' }, { id: 'e2', groupId: 'g2' }];
  db.memberships = [
    { userId: 'alex', groupId: 'g1', role: 'OWNER' },
    { userId: 'rahul', groupId: 'g1', role: 'MEMBER' },
    { userId: 'aman', groupId: 'g1', role: 'ADMIN' },
    { userId: 'eve', groupId: 'g2', role: 'OWNER' },
  ];
  db.users = new Map([
    ['alex', { id: 'alex', name: 'Alex' }],
    ['rahul', { id: 'rahul', name: 'Rahul' }],
    ['aman', { id: 'aman', name: 'Aman' }],
    ['eve', { id: 'eve', name: 'Eve' }],
  ]);
  db.comments = [];
});

describe('reading and writing comments', () => {
  it('lets a member write a comment and read it back, oldest first', async () => {
    const first = await addComment(alex, 'e1', { content: 'Great dinner!' });
    await addComment(rahul, 'e1', { content: 'Agreed' });
    expect(first).toMatchObject({ content: 'Great dinner!', author: { id: 'alex', name: 'Alex' }, canEdit: true, canDelete: true, edited: false });

    const list = await listComments(rahul, 'e1');
    expect(list.map((c) => c.content)).toEqual(['Great dinner!', 'Agreed']);
    expect(list[0]).toMatchObject({ canEdit: false, canDelete: false });
    expect(list[1]).toMatchObject({ canEdit: true, canDelete: true });
  });

  it('keeps each expense’s comments separate', async () => {
    await addComment(alex, 'e1', { content: 'On the first' });
    await addComment(eve, 'e2', { content: 'On the second' });
    expect((await listComments(alex, 'e1')).map((c) => c.content)).toEqual(['On the first']);
  });

  it('shows admins and owners the delete button on everyone’s comments', async () => {
    await addComment(rahul, 'e1', { content: 'Mine' });
    expect((await listComments(aman, 'e1'))[0]).toMatchObject({ canEdit: false, canDelete: true });
    expect((await listComments(alex, 'e1'))[0]).toMatchObject({ canEdit: false, canDelete: true });
  });

  it('hides expenses and comments from people outside the group, with the same answer as a missing one', async () => {
    await addComment(alex, 'e1', { content: 'Private' });
    await expect(listComments(eve, 'e1')).rejects.toMatchObject({ status: 404 });
    await expect(addComment(eve, 'e1', { content: 'Hi' })).rejects.toMatchObject({ status: 404 });
    await expect(listComments(alex, 'nope')).rejects.toMatchObject({ status: 404 });
    await expect(editComment(eve, 'c1', { content: 'x' })).rejects.toMatchObject({ status: 404 });
    await expect(deleteComment(eve, 'c1')).rejects.toMatchObject({ status: 404 });
    expect(db.comments).toHaveLength(1);
  });
});

describe('editing', () => {
  it('lets the author edit, and marks it edited', async () => {
    await addComment(rahul, 'e1', { content: 'Original' });
    const edited = await editComment(rahul, 'c1', { content: 'Corrected' });
    expect(edited).toMatchObject({ content: 'Corrected', edited: true });
  });

  it('refuses everyone else, even an owner', async () => {
    await addComment(rahul, 'e1', { content: 'Original' });
    await expect(editComment(alex, 'c1', { content: 'Hijacked' })).rejects.toMatchObject({ status: 403 });
    await expect(editComment(aman, 'c1', { content: 'Hijacked' })).rejects.toMatchObject({ status: 403 });
    expect(db.comments[0].content).toBe('Original');
  });

  it('says a missing comment does not exist', async () => {
    await expect(editComment(alex, 'nope', { content: 'x' })).rejects.toMatchObject({ status: 404 });
  });
});

describe('deleting', () => {
  it('lets the author delete their own', async () => {
    await addComment(rahul, 'e1', { content: 'Oops' });
    await deleteComment(rahul, 'c1');
    expect(db.comments).toEqual([]);
  });

  it('lets an owner or an admin delete anyone’s', async () => {
    await addComment(rahul, 'e1', { content: 'One' });
    await addComment(rahul, 'e1', { content: 'Two' });
    await deleteComment(alex, 'c1');
    await deleteComment(aman, 'c2');
    expect(db.comments).toEqual([]);
  });

  it('refuses another ordinary member', async () => {
    await addComment(alex, 'e1', { content: 'Keep me' });
    await expect(deleteComment(rahul, 'c1')).rejects.toMatchObject({ status: 403 });
    expect(db.comments).toHaveLength(1);
  });
});