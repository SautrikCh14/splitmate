import { describe, it, expect } from 'vitest';
import { runDemoSeed } from '../../src/demo/runDemoSeed.js';
import { buildDemoPlan, countPlan } from '../../src/demo/demoPlan.js';
import { createRecurringSchema } from '../../src/validators/recurringValidators.js';
import { commentSchema } from '../../src/validators/commentValidators.js';

const TODAY = '2026-12-24';

function makeWorld({ existing = false, failOn = null } = {}) {
  const calls = [];
  const created = [];
  const memberships = [];
  const logins = [];
  const counters = { user: 1, group: 1, expense: 1, recurring: 1, settlement: 1 };

  const prisma = {
    user: {
      findFirst: async () => (existing ? { id: 'old' } : null),
      create: async ({ data }) => {
        const id = `u${counters.user++}`;
        created.push({ id, ...data });
        return { id };
      },
    },
    groupMember: {
      create: async ({ data }) => {
        memberships.push(data);
        return data;
      },
    },
  };

  const respond = (path) => {
    if (path === '/api/groups') return { status: 201, body: { group: { id: `g${counters.group++}` } } };
    if (path === '/api/expenses') return { status: 201, body: { expense: { id: `e${counters.expense++}` } } };
    if (path === '/api/recurring') return { status: 201, body: { recurring: { id: `r${counters.recurring++}` } } };
    if (path === '/api/settlements') return { status: 201, body: { settlement: { id: `s${counters.settlement++}` } } };
    return { status: 200, body: {} };
  };

  const connect = async (email, password) => {
    logins.push({ email, password });
    return {
      post: async (path, body) => {
        calls.push({ as: email, path, body });
        if (failOn && path.startsWith(failOn)) return { status: 400, body: { message: 'Nope' } };
        return respond(path);
      },
    };
  };

  return { prisma, connect, calls, created, memberships, logins, hash: async (password) => `hashed:${password}` };
}

const plan = buildDemoPlan(TODAY);
const emailOf = (key) => plan.users.find((user) => user.key === key).email;
const kindOf = (call) => {
  if (call.path === '/api/groups') return 'group';
  if (call.path === '/api/expenses') return 'expense';
  if (call.path === '/api/recurring') return 'recurring';
  if (call.path.endsWith('/pause')) return 'pause';
  if (call.path === '/api/settlements') return 'settlement';
  if (call.path.endsWith('/void')) return 'void';
  if (call.path.endsWith('/comments')) return 'comment';
  return call.path;
};

describe('creating the people', () => {
  it('stores only a hash of the password, logs each person in once, and uses the demo password to do so', async () => {
    const world = makeWorld();
    await runDemoSeed({ ...world, plan });
    expect(world.created).toHaveLength(4);
    for (const person of world.created) {
      expect(person.passwordHash).toBe(`hashed:${plan.password}`);
      expect(JSON.stringify(person)).not.toContain(`"${plan.password}"`);
    }
    expect(world.logins.map((login) => login.email)).toEqual(plan.users.map((user) => user.email));
    expect(world.logins.every((login) => login.password === plan.password)).toBe(true);
  });
});

describe('filling the groups', () => {
  it('creates each group as its owner, and adds the members in order with the right roles', async () => {
    const world = makeWorld();
    await runDemoSeed({ ...world, plan });
    const groupCalls = world.calls.filter((call) => kindOf(call) === 'group');
    expect(groupCalls.map((call) => [call.as, call.body])).toEqual([
      [emailOf('aarav'), { name: 'Goa Trip', currency: 'INR' }],
      [emailOf('diya'), { name: 'Flat 4B', currency: 'INR' }],
      [emailOf('aarav'), { name: 'Lisbon Weekend', currency: 'EUR' }],
    ]);

    const idOf = (key) => world.created.find((person) => person.email === emailOf(key)).id;
    expect(world.memberships).toEqual([
      { groupId: 'g1', userId: idOf('diya'), role: 'ADMIN' },
      { groupId: 'g1', userId: idOf('kabir'), role: 'MEMBER' },
      { groupId: 'g1', userId: idOf('meera'), role: 'MEMBER' },
      { groupId: 'g2', userId: idOf('aarav'), role: 'MEMBER' },
      { groupId: 'g2', userId: idOf('meera'), role: 'MEMBER' },
      { groupId: 'g3', userId: idOf('diya'), role: 'MEMBER' },
    ]);
  });

  it('does things in a sensible order within each group: expenses, then recurring, then payments, then comments', async () => {
    const world = makeWorld();
    await runDemoSeed({ ...world, plan });
    const kinds = world.calls.map(kindOf);
    const order = { group: 0, expense: 1, recurring: 2, pause: 2, settlement: 3, void: 3, comment: 4 };
    const starts = kinds.map((kind, index) => (kind === 'group' ? index : -1)).filter((index) => index >= 0);
    starts.forEach((start, index) => {
      const slice = kinds.slice(start, starts[index + 1] ?? kinds.length);
      const ranks = slice.map((kind) => order[kind]);
      expect(ranks, `group ${index + 1}`).toEqual([...ranks].sort((a, b) => a - b));
    });
  });

  it('has each thing done by the right person', async () => {
    const world = makeWorld();
    await runDemoSeed({ ...world, plan });
    const goa = plan.groups[0];
    const expenseCalls = world.calls.filter((call) => kindOf(call) === 'expense').slice(0, goa.expenses.length);
    expenseCalls.forEach((call, index) => expect(call.as).toBe(emailOf(goa.expenses[index].paidBy)));

    const settlementCalls = world.calls.filter((call) => kindOf(call) === 'settlement').slice(0, goa.settlements.length);
    settlementCalls.forEach((call, index) => expect(call.as).toBe(emailOf(goa.settlements[index].from)));

    const commentCalls = world.calls.filter((call) => kindOf(call) === 'comment').slice(0, goa.comments.length);
    commentCalls.forEach((call, index) => expect(call.as).toBe(emailOf(goa.comments[index].by)));

    const flatRecurring = world.calls.filter((call) => kindOf(call) === 'recurring');
    expect(flatRecurring.map((call) => call.as)).toEqual([emailOf('diya'), emailOf('aarav'), emailOf('meera')]);
  });

  it('sends expenses in the shape the server expects, with the right people and values', async () => {
    const world = makeWorld();
    await runDemoSeed({ ...world, plan });
    const idOf = (key) => world.created.find((person) => person.email === emailOf(key)).id;
    const calls = world.calls.filter((call) => kindOf(call) === 'expense');

    const cabs = calls[0].body;
    expect(cabs).toEqual({
      groupId: 'g1',
      description: 'Airport cabs',
      amount: 215000,
      paidById: idOf('aarav'),
      date: plan.groups[0].expenses[0].date,
      category: 'TRAVEL',
      splitType: 'PERCENTAGE',
      participants: [
        { userId: idOf('aarav'), value: 4000 },
        { userId: idOf('diya'), value: 2000 },
        { userId: idOf('kabir'), value: 2000 },
        { userId: idOf('meera'), value: 2000 },
      ],
    });

    const hotel = calls[1].body;
    expect(hotel.participants.every((person) => !('value' in person))).toBe(true);
    expect(hotel).not.toHaveProperty('notes');

    const scooters = calls[2].body;
    expect(scooters.notes).toBe('Kabir and Meera each took a scooter');
    expect(scooters.participants.map((person) => person.value)).toEqual([1, 1, 2, 2]);
  });

  it('sends recurring expenses and comments in shapes the server’s own rules accept', async () => {
    const world = makeWorld();
    await runDemoSeed({ ...world, plan });
    for (const call of world.calls.filter((item) => kindOf(item) === 'recurring')) {
      expect(createRecurringSchema.safeParse(call.body).success, call.body.description).toBe(true);
      expect(call.body.endDate).toBeNull();
    }
    for (const call of world.calls.filter((item) => kindOf(item) === 'comment')) {
      expect(commentSchema.safeParse(call.body).success).toBe(true);
    }
  });

  it('pauses only the recurring expense that is meant to be paused, and cancels only the payment meant to be cancelled', async () => {
    const world = makeWorld();
    await runDemoSeed({ ...world, plan });
    const pauses = world.calls.filter((call) => kindOf(call) === 'pause');
    expect(pauses).toHaveLength(1);
    expect(pauses[0].path).toBe('/api/recurring/r3/pause');
    expect(pauses[0].as).toBe(emailOf('meera'));

    const voids = world.calls.filter((call) => kindOf(call) === 'void');
    expect(voids).toHaveLength(1);
    const voidIndex = world.calls.indexOf(voids[0]);
    expect(kindOf(world.calls[voidIndex - 1])).toBe('settlement');
    expect(world.calls[voidIndex - 1].body.amount).toBe(300000);
    expect(voids[0].path).toBe('/api/settlements/s3/void');
  });

  it('puts each comment on the right expense', async () => {
    const world = makeWorld();
    await runDemoSeed({ ...world, plan });
    const comments = world.calls.filter((call) => kindOf(call) === 'comment');
    expect(comments[0].path).toBe('/api/expenses/e2/comments');
    expect(comments[1].path).toBe('/api/expenses/e3/comments');
    expect(comments[2].path).toBe('/api/expenses/e5/comments');
    expect(comments[3].path).toBe('/api/expenses/e13/comments');
    expect(comments[4].path).toBe('/api/expenses/e14/comments');
  });
});

describe('the whole run', () => {
  it('reports what it made, and says so as it goes', async () => {
    const world = makeWorld();
    const lines = [];
    const summary = await runDemoSeed({ ...world, plan, log: (line) => lines.push(line) });
    expect(summary).toEqual({ skipped: false, ...countPlan(plan) });
    expect(lines).toEqual(['Created 4 people', 'Filled “Goa Trip”', 'Filled “Flat 4B”', 'Filled “Lisbon Weekend”']);
  });

  it('changes nothing when the demo people already exist', async () => {
    const world = makeWorld({ existing: true });
    const summary = await runDemoSeed({ ...world, plan });
    expect(summary).toEqual({ skipped: true });
    expect(world.created).toEqual([]);
    expect(world.calls).toEqual([]);
    expect(world.logins).toEqual([]);
  });

  it('stops with a clear message, naming what it was doing, when the server refuses something', async () => {
    const world = makeWorld({ failOn: '/api/expenses' });
    await expect(runDemoSeed({ ...world, plan })).rejects.toThrow('Adding “Airport cabs” failed (400): Nope');
    expect(world.calls.some((call) => kindOf(call) === 'settlement')).toBe(false);
  });

  it('explains a refusal that came without a message', async () => {
    const world = makeWorld();
    const connect = async () => ({ post: async () => ({ status: 500, body: undefined }) });
    await expect(runDemoSeed({ ...world, connect, plan })).rejects.toThrow('Creating “Goa Trip” failed (500): no message');
  });
});