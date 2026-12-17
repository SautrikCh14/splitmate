import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const db = { recurring: new Map(), expenses: [], activities: [], members: [], groups: new Map(), users: new Map(), seq: 1, failFor: null };
const lock = { chain: Promise.resolve() };
const day = (iso) => new Date(`${iso}T00:00:00.000Z`);
const iso = (date) => date.toISOString().slice(0, 10);

vi.mock('../../src/config/db.js', () => {
  const clone = (value) => (value ? structuredClone(value) : value);
  const prisma = {
    $transaction: async (work) => {
      const run = lock.chain.then(() => work(prisma));
      lock.chain = run.catch(() => {});
      return run;
    },
    $executeRaw: async () => 0,
    recurringExpense: {
      findUnique: async ({ where }) => clone(db.recurring.get(where.id)) ?? null,
      findMany: async ({ where }) => {
        const rows = [...db.recurring.values()].filter(
          (row) =>
            (where.isActive === undefined || row.isActive === where.isActive) &&
            (!where.nextDueDate?.lte || row.nextDueDate <= where.nextDueDate.lte) &&
            (!where.groupId?.in || where.groupId.in.includes(row.groupId))
        );
        return rows
          .sort((a, b) => Number(b.isActive) - Number(a.isActive) || a.nextDueDate - b.nextDueDate || a.id.localeCompare(b.id))
          .map(clone);
      },
      create: async ({ data }) => {
        const row = { id: `r${db.seq++}`, isActive: true, lastGeneratedAt: null, createdAt: new Date(), ...structuredClone(data) };
        db.recurring.set(row.id, row);
        return clone(row);
      },
      update: async ({ where, data }) => {
        const row = { ...db.recurring.get(where.id), ...structuredClone(data) };
        db.recurring.set(where.id, row);
        return clone(row);
      },
      delete: async ({ where }) => {
        db.recurring.delete(where.id);
      },
    },
    groupMember: {
      findMany: async ({ where }) =>
        where.groupId
          ? db.members.filter((m) => m.groupId === where.groupId).map((m) => ({ userId: m.userId }))
          : db.members.filter((m) => m.userId === where.userId).map((m) => ({ role: m.role, group: db.groups.get(m.groupId) })),
      findUnique: async ({ where }) =>
        db.members.find((m) => m.userId === where.userId_groupId.userId && m.groupId === where.userId_groupId.groupId) ?? null,
    },
    expense: {
      findFirst: async ({ where }) =>
        db.expenses.find((e) => e.recurringExpenseId === where.recurringExpenseId && e.date.getTime() === where.date.getTime()) ?? null,
      create: async ({ data }) => {
        if (db.failFor && data.description === db.failFor) throw new Error('database hiccup');
        const { splits, ...fields } = structuredClone(data);
        const row = { id: `e${db.seq++}`, ...fields, splits: splits.create };
        db.expenses.push(row);
        return { id: row.id };
      },
    },
    activity: {
      create: async ({ data }) => {
        db.activities.push(structuredClone(data));
      },
    },
    user: { findMany: async ({ where }) => [...db.users.values()].filter((u) => where.id.in.includes(u.id)) },
  };
  return { prisma };
});

const { createRecurring, deleteRecurring, listRecurring, pauseRecurring, processDueRecurring, processRecurring, resumeRecurring, updateRecurring } =
  await import('../../src/services/recurringService.js');

const alex = { id: 'alex' };
const rahul = { id: 'rahul' };
const aman = { id: 'aman' };
const eve = { id: 'eve' };
const everyone = [{ userId: 'alex' }, { userId: 'rahul' }, { userId: 'aman' }];

function seed(over = {}) {
  const row = {
    id: `r${db.seq++}`, groupId: 'g1', createdById: 'alex', paidById: 'alex', description: 'Rent', amount: 10000, category: 'UTILITIES',
    splitType: 'EQUAL', splitConfig: { participants: everyone.map((p) => ({ ...p })), anchorDay: 1 }, frequency: 'MONTHLY',
    nextDueDate: day('2026-09-01'), endDate: null, lastGeneratedAt: null, isActive: true, createdAt: new Date(), ...over,
  };
  db.recurring.set(row.id, row);
  return row;
}

beforeEach(() => {
  db.recurring = new Map();
  db.expenses = [];
  db.activities = [];
  db.seq = 1;
  db.failFor = null;
  lock.chain = Promise.resolve();
  db.groups = new Map([['g1', { id: 'g1', name: 'Flat', currency: 'INR' }], ['g2', { id: 'g2', name: 'Other', currency: 'INR' }]]);
  db.members = [
    { userId: 'alex', groupId: 'g1', role: 'OWNER' },
    { userId: 'rahul', groupId: 'g1', role: 'MEMBER' },
    { userId: 'aman', groupId: 'g1', role: 'ADMIN' },
    { userId: 'eve', groupId: 'g2', role: 'OWNER' },
  ];
  db.users = new Map([['alex', { id: 'alex', name: 'Alex' }], ['rahul', { id: 'rahul', name: 'Rahul' }], ['aman', { id: 'aman', name: 'Aman' }], ['eve', { id: 'eve', name: 'Eve' }]]);
});

describe('generating expenses', () => {
  it('creates every missed occurrence exactly once, with exact splits, links and activity', async () => {
    const row = seed();
    const result = await processRecurring(row.id, '2026-12-15');

    expect(result).toEqual({ created: 4, paused: null });
    expect(db.expenses.map((e) => iso(e.date))).toEqual(['2026-09-01', '2026-10-01', '2026-11-01', '2026-12-01']);
    for (const expense of db.expenses) {
      expect(expense).toMatchObject({ recurringExpenseId: row.id, createdById: 'alex', paidById: 'alex', groupId: 'g1', amount: 10000, description: 'Rent', category: 'UTILITIES' });
      expect(expense.splits.map((s) => s.amount)).toEqual([3334, 3333, 3333]);
      expect(expense.splits.reduce((sum, s) => sum + s.amount, 0)).toBe(10000);
    }
    expect(iso(db.recurring.get(row.id).nextDueDate)).toBe('2027-01-01');
    expect(db.recurring.get(row.id).lastGeneratedAt).toBeInstanceOf(Date);
    expect(db.activities).toHaveLength(4);
    expect(db.activities[0]).toMatchObject({ action: 'EXPENSE_ADDED', groupId: 'g1', userId: 'alex' });
  });

  it('creates nothing when run again, or when nothing is due yet', async () => {
    const row = seed();
    await processRecurring(row.id, '2026-12-15');
    expect((await processRecurring(row.id, '2026-12-15')).created).toBe(0);
    seed({ id: 'future', nextDueDate: day('2027-06-01') });
    expect((await processRecurring('future', '2026-12-15')).created).toBe(0);
    expect(db.expenses).toHaveLength(4);
  });

  it('never creates the same expense twice when two runs happen at the same moment', async () => {
    const row = seed();
    await Promise.all([processRecurring(row.id, '2026-12-15'), processRecurring(row.id, '2026-12-15'), processRecurring(row.id, '2026-12-15')]);
    expect(db.expenses.map((e) => iso(e.date))).toEqual(['2026-09-01', '2026-10-01', '2026-11-01', '2026-12-01']);
    expect(db.activities).toHaveLength(4);
  });

  it('does not create a second expense when one already exists for that date, such as after a crash', async () => {
    const row = seed({ nextDueDate: day('2026-11-01') });
    db.expenses.push({ id: 'old', recurringExpenseId: row.id, date: day('2026-11-01'), splits: [] });
    const result = await processRecurring(row.id, '2026-12-15');
    expect(result.created).toBe(2);
    expect(db.expenses.filter((e) => iso(e.date) === '2026-11-01')).toHaveLength(1);
    expect(db.activities).toHaveLength(1);
    expect(iso(db.recurring.get(row.id).nextDueDate)).toBe('2027-01-01');
  });

  it('stops at the end date and marks itself finished', async () => {
    const row = seed({ endDate: day('2026-11-01') });
    expect((await processRecurring(row.id, '2026-12-15')).created).toBe(3);
    expect(db.recurring.get(row.id).isActive).toBe(false);
    expect(iso(db.recurring.get(row.id).nextDueDate)).toBe('2026-12-01');
    expect((await processRecurring(row.id, '2027-03-01')).created).toBe(0);
  });

  it('marks itself finished as soon as its last occurrence is made, even when nothing else is due yet', async () => {
    const row = seed({ endDate: day('2026-11-01') });
    await processRecurring(row.id, '2026-11-15');
    expect(db.recurring.get(row.id).isActive).toBe(false);
    expect(iso(db.recurring.get(row.id).nextDueDate)).toBe('2026-12-01');
  });

  it('creates at most 31 in one run, and the rest on the next, with no repeats', async () => {
    const row = seed({ frequency: 'DAILY', nextDueDate: day('2026-01-01'), splitConfig: { participants: everyone, anchorDay: 1 } });
    expect((await processRecurring(row.id, '2026-12-31')).created).toBe(31);
    expect((await processRecurring(row.id, '2026-12-31')).created).toBe(31);
    const dates = db.expenses.map((e) => iso(e.date));
    expect(new Set(dates).size).toBe(62);
    expect(dates.at(-1)).toBe('2026-03-03');
  });

  it('keeps the 31st through February', async () => {
    const row = seed({ nextDueDate: day('2026-01-31'), splitConfig: { participants: everyone, anchorDay: 31 } });
    await processRecurring(row.id, '2026-05-31');
    expect(db.expenses.map((e) => iso(e.date))).toEqual(['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30', '2026-05-31']);
  });

  it('stores percentage and share details with each person’s split', async () => {
    const percentage = seed({
      splitType: 'PERCENTAGE',
      nextDueDate: day('2026-12-01'),
      splitConfig: { participants: [{ userId: 'alex', value: 5000 }, { userId: 'rahul', value: 3000 }, { userId: 'aman', value: 2000 }], anchorDay: 1 },
    });
    await processRecurring(percentage.id, '2026-12-15');
    expect(db.expenses[0].splits.map((s) => [s.amount, s.percentage, s.shares])).toEqual([[5000, 5000, null], [3000, 3000, null], [2000, 2000, null]]);

    db.expenses = [];
    const shares = seed({
      splitType: 'SHARES',
      nextDueDate: day('2026-12-01'),
      splitConfig: { participants: [{ userId: 'alex', value: 2 }, { userId: 'rahul', value: 1 }, { userId: 'aman', value: 1 }], anchorDay: 1 },
    });
    await processRecurring(shares.id, '2026-12-15');
    expect(db.expenses[0].splits.map((s) => [s.amount, s.shares])).toEqual([[5000, 2], [2500, 1], [2500, 1]]);
  });

  it('pauses with a reason, creating nothing, when the person who set it up has left', async () => {
    const row = seed();
    db.members = db.members.filter((m) => m.userId !== 'alex');
    const result = await processRecurring(row.id, '2026-12-15');
    expect(result).toEqual({ created: 0, paused: 'The person who set this up has left the group' });
    expect(db.expenses).toEqual([]);
    expect(db.recurring.get(row.id)).toMatchObject({ isActive: false });
    expect(db.recurring.get(row.id).splitConfig.pausedReason).toBe('The person who set this up has left the group');
    expect((await processRecurring(row.id, '2026-12-15')).created).toBe(0);
  });

  it('pauses when someone in the split has left, but keeps what was already created', async () => {
    const row = seed({ nextDueDate: day('2026-11-01') });
    await processRecurring(row.id, '2026-11-15');
    db.members = db.members.filter((m) => m.userId !== 'aman');
    const result = await processRecurring(row.id, '2026-12-15');
    expect(result.paused).toBe('Everyone in the split must be a member of the group');
    expect(db.expenses).toHaveLength(1);
  });
});

describe('processing everything that is due', () => {
  it('handles only active, due ones, and can be limited to some groups', async () => {
    seed({ id: 'due', nextDueDate: day('2026-12-01') });
    seed({ id: 'paused', isActive: false, nextDueDate: day('2026-12-01') });
    seed({ id: 'later', nextDueDate: day('2027-02-01') });
    seed({ id: 'elsewhere', groupId: 'g2', nextDueDate: day('2026-12-01'), splitConfig: { participants: [{ userId: 'eve' }], anchorDay: 1 }, createdById: 'eve', paidById: 'eve' });

    const only = await processDueRecurring({ today: '2026-12-15', groupIds: ['g1'] });
    expect(only).toEqual({ created: 1, paused: 0, failed: 0 });
    expect(db.expenses.map((e) => e.recurringExpenseId)).toEqual(['due']);

    const rest = await processDueRecurring({ today: '2026-12-15' });
    expect(rest.created).toBe(1);
  });

  it('lets one failure happen without stopping the others', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    seed({ id: 'bad', description: 'Boom', nextDueDate: day('2026-12-01') });
    seed({ id: 'good', nextDueDate: day('2026-12-01') });
    db.failFor = 'Boom';

    const totals = await processDueRecurring({ today: '2026-12-15' });
    expect(totals).toEqual({ created: 1, paused: 0, failed: 1 });
    expect(db.expenses.map((e) => e.recurringExpenseId)).toEqual(['good']);
    expect(iso(db.recurring.get('bad').nextDueDate)).toBe('2026-12-01');
    quiet.mockRestore();
  });
});

describe('creating, listing and changing', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-15T10:00:00Z'));
  });
  afterEach(() => vi.useRealTimers());

  const input = (over = {}) => ({
    groupId: 'g1', description: 'Rent', amount: 10000, paidById: 'alex', category: 'UTILITIES', splitType: 'EQUAL',
    participants: everyone, frequency: 'MONTHLY', startDate: '2026-12-15', endDate: null, ...over,
  });
  const failure = async (promise) => promise.then(() => null, (error) => error);

  it('creates one starting today, makes the first expense straight away, and shows the next date', async () => {
    const created = await createRecurring(alex, input());
    expect(db.expenses).toHaveLength(1);
    expect(iso(db.expenses[0].date)).toBe('2026-12-15');
    expect(created).toMatchObject({
      status: 'ACTIVE', nextDueDate: '2027-01-15', groupName: 'Flat', canManage: true, paidBy: { name: 'Alex' }, createdBy: { name: 'Alex' },
      upcoming: ['2027-01-15', '2027-02-15', '2027-03-15'],
    });
    expect(created.participants.map((p) => p.name)).toEqual(['Alex', 'Rahul', 'Aman']);
  });

  it('waits when it starts in the future, and remembers the 31st', async () => {
    const created = await createRecurring(alex, input({ startDate: '2026-12-31' }));
    expect(db.expenses).toEqual([]);
    expect(created.nextDueDate).toBe('2026-12-31');
    expect([...db.recurring.values()][0].splitConfig.anchorDay).toBe(31);
  });

  it('refuses outsiders, old start dates, and bad setups, saying which field', async () => {
    expect((await failure(createRecurring(eve, input()))).status).toBe(404);
    expect((await failure(createRecurring(alex, input({ startDate: '2026-01-01' })))).details).toEqual({ startDate: 'The first date can be at most 31 days in the past' });
    expect((await failure(createRecurring(alex, input({ paidById: 'eve' })))).details.paidById).toBeTruthy();
    expect((await failure(createRecurring(alex, input({ splitType: 'EXACT', participants: everyone.map((p) => ({ ...p, value: 100 })) })))).details.split).toMatch(/short of the total/);
    expect(db.recurring.size).toBe(0);
  });

  it('lists only the person’s groups, brings due ones up to date first, and puts running ones first', async () => {
    seed({ id: 'old', nextDueDate: day('2026-12-01') });
    seed({ id: 'paused', isActive: false, nextDueDate: day('2026-10-01') });
    seed({ id: 'elsewhere', groupId: 'g2', nextDueDate: day('2026-12-01'), splitConfig: { participants: [{ userId: 'eve' }], anchorDay: 1 }, createdById: 'eve', paidById: 'eve' });

    const list = await listRecurring(rahul);
    expect(list.map((r) => [r.id, r.status])).toEqual([['old', 'ACTIVE'], ['paused', 'PAUSED']]);
    expect(list[0].nextDueDate).toBe('2027-01-01');
    expect(db.expenses.map((e) => e.recurringExpenseId)).toEqual(['old']);
    expect(list[0].canManage).toBe(false);
    expect((await listRecurring({ id: 'nobody' }))).toEqual([]);
  });

  it('lets the creator or an admin change it, but not another member', async () => {
    const row = seed({ nextDueDate: day('2026-12-15') });
    const change = { description: 'Rent (new)', amount: 12000, paidById: 'alex', category: 'UTILITIES', splitType: 'EQUAL', participants: everyone, frequency: 'MONTHLY', nextDueDate: '2026-12-15', endDate: null };

    expect((await failure(updateRecurring(rahul, row.id, change))).status).toBe(403);
    expect((await updateRecurring(alex, row.id, change)).description).toBe('Rent (new)');
    expect((await updateRecurring(aman, row.id, { ...change, amount: 13000 })).amount).toBe(13000);
    expect((await failure(updateRecurring(eve, row.id, change))).status).toBe(404);
    expect((await failure(updateRecurring(alex, row.id, { ...change, paidById: 'eve' }))).details.paidById).toBeTruthy();
    expect((await failure(updateRecurring(alex, row.id, { ...change, nextDueDate: '2026-01-01' }))).details.nextDueDate).toBeTruthy();
  });

  it('keeps the 31st when other things change, and resets the day only when the date or frequency changes', async () => {
    const row = seed({ nextDueDate: day('2026-02-28'), splitConfig: { participants: everyone, anchorDay: 31 } });
    const change = { description: 'Rent', amount: 10000, paidById: 'alex', category: 'UTILITIES', splitType: 'EQUAL', participants: everyone, frequency: 'MONTHLY', nextDueDate: '2026-02-28', endDate: null };
    vi.setSystemTime(new Date('2026-03-01T10:00:00Z'));

    await updateRecurring(alex, row.id, { ...change, amount: 11000 });
    expect(db.recurring.get(row.id).splitConfig.anchorDay).toBe(31);
    await updateRecurring(alex, row.id, { ...change, nextDueDate: '2026-03-10' });
    expect(db.recurring.get(row.id).splitConfig.anchorDay).toBe(10);
  });

  it('pauses and resumes, and resuming skips what was missed instead of back-filling', async () => {
    const row = seed({ nextDueDate: day('2026-09-01') });
    expect((await pauseRecurring(alex, row.id)).status).toBe('PAUSED');
    expect((await failure(pauseRecurring(alex, row.id))).status).toBe(409);
    expect((await failure(pauseRecurring(rahul, row.id))).status).toBe(403);

    const resumed = await resumeRecurring(alex, row.id);
    expect(resumed).toMatchObject({ status: 'ACTIVE', nextDueDate: '2027-01-01' });
    expect(db.expenses).toEqual([]);
    expect((await failure(resumeRecurring(alex, row.id))).status).toBe(409);
  });

  it('will not resume one that has ended, or one that cannot work any more', async () => {
    const ended = seed({ isActive: false, endDate: day('2026-10-01'), nextDueDate: day('2026-11-01') });
    expect((await failure(resumeRecurring(alex, ended.id))).message).toBe('This recurring expense has already ended');

    const endsSoon = seed({ isActive: false, endDate: day('2026-12-20'), nextDueDate: day('2026-09-01') });
    expect((await failure(resumeRecurring(alex, endsSoon.id))).message).toBe('This recurring expense has already ended');

    const broken = seed({ isActive: false, paidById: 'eve' });
    const error = await failure(resumeRecurring(alex, broken.id));
    expect(error.status).toBe(409);
    expect(error.message).toMatch(/cannot restart yet/);
  });

  it('can be deleted by the creator or an admin, leaving the expenses it made', async () => {
    const row = seed({ nextDueDate: day('2026-12-01') });
    await processRecurring(row.id, '2026-12-15');
    expect((await failure(deleteRecurring(rahul, row.id))).status).toBe(403);
    expect((await failure(deleteRecurring(eve, row.id))).status).toBe(404);
    await deleteRecurring(aman, row.id);
    expect(db.recurring.size).toBe(0);
    expect(db.expenses).toHaveLength(1);
  });
});