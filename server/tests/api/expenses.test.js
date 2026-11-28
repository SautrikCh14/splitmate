import { describe, it, expect, beforeEach, afterAll, afterEach, vi } from 'vitest';
import request from 'supertest';
import app from '../../src/app.js';
import { prisma } from '../../src/config/db.js';
import { resetDatabase, createUser, addMember } from '../helpers.js';

beforeEach(resetDatabase);
afterEach(() => vi.restoreAllMocks());
afterAll(async () => {
  await resetDatabase();
  await prisma.$disconnect();
});

// Alex owns the group and joined first, then Priya (admin), Rahul and Aman (members).
// Eve is not in the group. Join times are set explicitly so "join order" is certain.
async function makeTeam() {
  const alex = await createUser(app, 'Alex');
  const priya = await createUser(app, 'Priya');
  const rahul = await createUser(app, 'Rahul');
  const aman = await createUser(app, 'Aman');
  const eve = await createUser(app, 'Eve');

  const group = (await alex.agent.post('/api/groups').send({ name: 'Goa Trip 2026', currency: 'INR' })).body.group;
  await addMember(group.id, priya.user.id, 'ADMIN');
  await addMember(group.id, rahul.user.id, 'MEMBER');
  await addMember(group.id, aman.user.id, 'MEMBER');

  const base = Date.now() - 100_000;
  for (const [index, person] of [alex, priya, rahul, aman].entries()) {
    await prisma.groupMember.update({
      where: { userId_groupId: { userId: person.user.id, groupId: group.id } },
      data: { joinedAt: new Date(base + index * 1000) },
    });
  }
  return { alex, priya, rahul, aman, eve, group };
}

const ids = (...people) => people.map((p) => ({ userId: p.user.id }));

function payload(team, overrides = {}) {
  const { group, alex, rahul, aman } = team;
  return {
    groupId: group.id,
    description: 'Beach shack dinner',
    amount: 10000,
    paidById: alex.user.id,
    date: '2026-11-06',
    category: 'FOOD',
    splitType: 'EQUAL',
    participants: ids(alex, rahul, aman),
    ...overrides,
  };
}

const create = (agent, body) => agent.post('/api/expenses').send(body);

// Inserts an expense directly (fast), for tests about listing and filtering.
async function seed(team, { description = 'Dinner', amount = 10000, date = '2026-11-01', category = 'FOOD', paidBy = team.alex, splitWith = [] } = {}) {
  return prisma.expense.create({
    data: {
      description,
      amount,
      paidById: paidBy.user.id,
      createdById: paidBy.user.id,
      groupId: team.group.id,
      category,
      splitType: 'EQUAL',
      date: new Date(`${date}T00:00:00.000Z`),
      splits: { create: splitWith.map((p) => ({ userId: p.user.id, amount: Math.floor(amount / splitWith.length) })) },
    },
  });
}

const amountsByName = (splits) => Object.fromEntries(splits.map((s) => [s.name, s.amount]));
const total = (splits) => splits.reduce((sum, s) => sum + s.amount, 0);

describe('POST /api/expenses/preview', () => {
  it('shows the split without saving anything', async () => {
    const team = await makeTeam();
    const res = await team.rahul.agent.post('/api/expenses/preview').send(payload(team));

    expect(res.status).toBe(200);
    expect(amountsByName(res.body.preview.splits)).toEqual({ Alex: 3334, Rahul: 3333, Aman: 3333 });
    expect(await prisma.expense.count()).toBe(0);
    expect(await prisma.activity.count({ where: { action: 'EXPENSE_ADDED' } })).toBe(0);
  });

  it('puts people in the group’s join order, whatever order the client sends', async () => {
    const team = await makeTeam();
    const body = payload(team, { participants: ids(team.aman, team.rahul, team.alex) }); // reversed
    const res = await team.alex.agent.post('/api/expenses/preview').send(body);

    expect(res.body.preview.splits.map((s) => s.name)).toEqual(['Alex', 'Rahul', 'Aman']);
    expect(amountsByName(res.body.preview.splits)).toEqual({ Alex: 3334, Rahul: 3333, Aman: 3333 }); // Alex joined first
  });

  it('lets the payer be left out of the split', async () => {
    const team = await makeTeam();
    const res = await team.alex.agent.post('/api/expenses/preview').send(payload(team, { participants: ids(team.rahul, team.aman) }));
    expect(res.status).toBe(200);
    expect(amountsByName(res.body.preview.splits)).toEqual({ Rahul: 5000, Aman: 5000 });
  });

  it('explains an exact split that does not add up', async () => {
    const team = await makeTeam();
    const body = payload(team, {
      splitType: 'EXACT',
      participants: [
        { userId: team.alex.user.id, value: 6000 },
        { userId: team.rahul.user.id, value: 2550 },
        { userId: team.aman.user.id, value: 1400 },
      ],
    });
    const res = await team.alex.agent.post('/api/expenses/preview').send(body);

    expect(res.status).toBe(400);
    expect(res.body.errors.split).toBe('The amounts add up to 99.50, which is 0.50 short of the total of 100.00');
  });

  it('names the person whose value is wrong', async () => {
    const team = await makeTeam();
    const body = payload(team, {
      splitType: 'SHARES',
      participants: [
        { userId: team.alex.user.id, value: 2 },
        { userId: team.rahul.user.id, value: 0 },
        { userId: team.aman.user.id, value: 1 },
      ],
    });
    const res = await team.alex.agent.post('/api/expenses/preview').send(body);
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.errors)).toEqual([team.rahul.user.id]);
  });

  it('refuses a payer or a participant who is not in the group', async () => {
    const team = await makeTeam();
    const badPayer = await team.alex.agent.post('/api/expenses/preview').send(payload(team, { paidById: team.eve.user.id }));
    expect(badPayer.status).toBe(400);
    expect(badPayer.body.errors).toHaveProperty('paidById');

    const badParticipant = await team.alex.agent.post('/api/expenses/preview').send(payload(team, { participants: ids(team.alex, team.eve) }));
    expect(badParticipant.status).toBe(400);
    expect(badParticipant.body.errors).toHaveProperty('participants');
  });

  it('is hidden from outsiders and needs a login', async () => {
    const team = await makeTeam();
    expect((await team.eve.agent.post('/api/expenses/preview').send(payload(team))).status).toBe(404);
    expect((await request(app).post('/api/expenses/preview').send(payload(team))).status).toBe(401);
  });
});

describe('POST /api/expenses (create)', () => {
  it('saves the expense with splits that add up exactly, and says who created it', async () => {
    const team = await makeTeam();
    const res = await create(team.rahul.agent, payload(team));

    expect(res.status).toBe(201);
    const { expense } = res.body;
    expect(expense).toMatchObject({
      description: 'Beach shack dinner',
      amount: 10000,
      currency: 'INR',
      category: 'FOOD',
      splitType: 'EQUAL',
      date: '2026-11-06',
      groupName: 'Goa Trip 2026',
      canEdit: true,
    });
    expect(expense.paidBy.name).toBe('Alex');
    expect(expense.createdBy.name).toBe('Rahul'); // the creator is the caller, not the payer
    expect(amountsByName(expense.splits)).toEqual({ Alex: 3334, Rahul: 3333, Aman: 3333 });
    expect(total(expense.splits)).toBe(10000);
    expect(expense.yourShare).toBe(3333); // Rahul's own share

    const saved = await prisma.expenseSplit.findMany({ where: { expenseId: expense.id } });
    expect(saved).toHaveLength(3);
    expect(saved.reduce((sum, s) => sum + s.amount, 0)).toBe(10000);
  });

  it('stores percentages as hundredths of a percent and shares as given', async () => {
    const team = await makeTeam();
    const percent = await create(team.alex.agent, payload(team, {
      splitType: 'PERCENTAGE',
      participants: [
        { userId: team.alex.user.id, value: 3333 },
        { userId: team.rahul.user.id, value: 3333 },
        { userId: team.aman.user.id, value: 3334 },
      ],
    }));
    expect(percent.body.expense.splits.map((s) => [s.amount, s.percentage, s.shares])).toEqual([[3333, 3333, null], [3333, 3333, null], [3334, 3334, null]]);

    const shares = await create(team.alex.agent, payload(team, {
      amount: 150000,
      splitType: 'SHARES',
      participants: [
        { userId: team.alex.user.id, value: 2 },
        { userId: team.rahul.user.id, value: 1 },
        { userId: team.aman.user.id, value: 1 },
      ],
    }));
    expect(shares.body.expense.splits.map((s) => [s.amount, s.shares, s.percentage])).toEqual([[75000, 2, null], [37500, 1, null], [37500, 1, null]]);
  });

  it('stores exact amounts as entered', async () => {
    const team = await makeTeam();
    const res = await create(team.alex.agent, payload(team, {
      splitType: 'EXACT',
      participants: [
        { userId: team.alex.user.id, value: 6000 },
        { userId: team.rahul.user.id, value: 2550 },
        { userId: team.aman.user.id, value: 1450 },
      ],
    }));
    expect(res.status).toBe(201);
    expect(res.body.expense.splits.map((s) => s.amount)).toEqual([6000, 2550, 1450]);
  });

  it('keeps the date exactly as chosen, with no time-zone drift', async () => {
    const team = await makeTeam();
    const res = await create(team.alex.agent, payload(team, { date: '2026-12-31' }));
    expect(res.body.expense.date).toBe('2026-12-31');
    const row = await prisma.expense.findUnique({ where: { id: res.body.expense.id } });
    expect(row.date.toISOString()).toBe('2026-12-31T00:00:00.000Z');
  });

  it('lets someone pay who is not part of the split, and a member add an expense', async () => {
    const team = await makeTeam();
    const res = await create(team.aman.agent, payload(team, { paidById: team.priya.user.id, participants: ids(team.rahul, team.aman) }));
    expect(res.status).toBe(201);
    expect(res.body.expense.paidBy.name).toBe('Priya');
    expect(res.body.expense.splits.map((s) => s.name)).toEqual(['Rahul', 'Aman']);
  });

  it('records who added it in the activity log, and the group total goes up', async () => {
    const team = await makeTeam();
    const res = await create(team.rahul.agent, payload(team));
    const activity = await prisma.activity.findFirst({ where: { action: 'EXPENSE_ADDED' } });

    expect(activity.description).toBe('Rahul added “Beach shack dinner”');
    expect(activity.metadata).toMatchObject({ expenseId: res.body.expense.id, amount: 10000 });
    const group = await team.alex.agent.get(`/api/groups/${team.group.id}`);
    expect(group.body.group.totalExpenses).toBe(10000);
  });

  it('turns blank notes into null, and defaults the category', async () => {
    const team = await makeTeam();
    const body = payload(team, { notes: '   ' });
    delete body.category;
    const res = await create(team.alex.agent, body);
    expect(res.body.expense.notes).toBeNull();
    expect(res.body.expense.category).toBe('OTHER');
  });

  it('rejects invalid input, saving nothing', async () => {
    const team = await makeTeam();
    const cases = [
      [{ description: '   ' }, 'description'],
      [{ description: 'x'.repeat(101) }, 'description'],
      [{ amount: 0 }, 'amount'],
      [{ amount: -500 }, 'amount'],
      [{ amount: 100.5 }, 'amount'],
      [{ amount: 1_000_000_001 }, 'amount'],
      [{ amount: '100' }, 'amount'],
      [{ date: '2026-02-30' }, 'date'],
      [{ date: '06/11/2026' }, 'date'],
      [{ date: '1999-12-31' }, 'date'],
      [{ category: 'FUN' }, 'category'],
      [{ splitType: 'HALF' }, 'splitType'],
      [{ notes: 'x'.repeat(501) }, 'notes'],
      [{ participants: [] }, 'participants'],
      [{ participants: ids(team.alex, team.alex) }, 'participants'],
    ];
    for (const [override, field] of cases) {
      const res = await create(team.alex.agent, payload(team, override));
      expect(res.status, JSON.stringify(override)).toBe(400);
      expect(res.body.errors, JSON.stringify(override)).toHaveProperty(field);
    }
    expect(await prisma.expense.count()).toBe(0);
    expect(await prisma.expenseSplit.count()).toBe(0);
  });

  it('is hidden from outsiders, and needs a login', async () => {
    const team = await makeTeam();
    expect((await create(team.eve.agent, payload(team))).status).toBe(404);
    expect((await create(request(app), payload(team))).status).toBe(401);
    expect((await create(team.alex.agent, payload(team, { groupId: 'no-such-group' }))).status).toBe(404);
    expect(await prisma.expense.count()).toBe(0);
  });
});

describe('GET /api/expenses/:id', () => {
  it('shows a member the expense, with their share, and whether they may change it', async () => {
    const team = await makeTeam();
    const made = (await create(team.rahul.agent, payload(team))).body.expense;

    const byCreator = await team.rahul.agent.get(`/api/expenses/${made.id}`);
    const byMember = await team.aman.agent.get(`/api/expenses/${made.id}`);
    const byAdmin = await team.priya.agent.get(`/api/expenses/${made.id}`);

    expect(byCreator.body.expense.canEdit).toBe(true);
    expect(byMember.body.expense.canEdit).toBe(false);
    expect(byMember.body.expense.yourShare).toBe(3333);
    expect(byAdmin.body.expense.canEdit).toBe(true);
    expect(byAdmin.body.expense.yourShare).toBe(0); // Priya is not in the split
  });

  it('treats an outsider exactly like an expense that does not exist', async () => {
    const team = await makeTeam();
    const made = (await create(team.alex.agent, payload(team))).body.expense;
    const real = await team.eve.agent.get(`/api/expenses/${made.id}`);
    const fake = await team.eve.agent.get('/api/expenses/does-not-exist');
    expect(real.status).toBe(404);
    expect(real.body).toEqual(fake.body);
  });
});

describe('PUT /api/expenses/:id (edit)', () => {
  it('replaces the details and the splits together', async () => {
    const team = await makeTeam();
    const made = (await create(team.rahul.agent, payload(team))).body.expense;

    const res = await team.rahul.agent.put(`/api/expenses/${made.id}`).send({
      description: 'Dinner and drinks',
      amount: 150000,
      paidById: team.rahul.user.id,
      date: '2026-11-07',
      category: 'ENTERTAINMENT',
      notes: 'Includes tip',
      splitType: 'SHARES',
      participants: [
        { userId: team.alex.user.id, value: 2 },
        { userId: team.rahul.user.id, value: 1 },
        { userId: team.aman.user.id, value: 1 },
      ],
    });

    expect(res.status).toBe(200);
    expect(res.body.expense).toMatchObject({ description: 'Dinner and drinks', amount: 150000, category: 'ENTERTAINMENT', date: '2026-11-07', notes: 'Includes tip', splitType: 'SHARES' });
    expect(res.body.expense.paidBy.name).toBe('Rahul');
    expect(res.body.expense.splits.map((s) => s.amount)).toEqual([75000, 37500, 37500]);

    const rows = await prisma.expenseSplit.findMany({ where: { expenseId: made.id } });
    expect(rows).toHaveLength(3); // the old three are gone, not added to
    expect(rows.reduce((sum, r) => sum + r.amount, 0)).toBe(150000);
  });

  it('can shrink the split to fewer people', async () => {
    const team = await makeTeam();
    const made = (await create(team.alex.agent, payload(team))).body.expense;
    const res = await team.alex.agent.put(`/api/expenses/${made.id}`).send({
      description: 'Dinner', amount: 10000, paidById: team.alex.user.id, date: '2026-11-06', splitType: 'EQUAL', participants: ids(team.alex, team.aman),
    });
    expect(res.body.expense.splits.map((s) => [s.name, s.amount])).toEqual([['Alex', 5000], ['Aman', 5000]]);
    expect(await prisma.expenseSplit.count({ where: { expenseId: made.id } })).toBe(2);
  });

  it('records an "edited" entry with the previous values', async () => {
    const team = await makeTeam();
    const made = (await create(team.alex.agent, payload(team))).body.expense;
    await team.alex.agent.put(`/api/expenses/${made.id}`).send({
      description: 'Dinner v2', amount: 20000, paidById: team.alex.user.id, date: '2026-11-06', splitType: 'EQUAL', participants: ids(team.alex, team.rahul, team.aman),
    });
    const activity = await prisma.activity.findFirst({ where: { action: 'EXPENSE_EDITED' } });
    expect(activity.description).toBe('Alex edited “Dinner v2”');
    expect(activity.metadata.previous).toEqual({ description: 'Beach shack dinner', amount: 10000 });
  });

  it('lets an owner or admin change someone else’s expense, but not another member', async () => {
    const team = await makeTeam();
    const made = (await create(team.rahul.agent, payload(team))).body.expense;
    const edit = (agent) => agent.put(`/api/expenses/${made.id}`).send({
      description: 'Changed', amount: 10000, paidById: team.alex.user.id, date: '2026-11-06', splitType: 'EQUAL', participants: ids(team.alex, team.rahul, team.aman),
    });

    expect((await edit(team.aman.agent)).status).toBe(403);
    expect((await prisma.expense.findUnique({ where: { id: made.id } })).description).toBe('Beach shack dinner');
    expect((await edit(team.priya.agent)).status).toBe(200); // admin
    expect((await edit(team.alex.agent)).status).toBe(200); // owner
    expect((await edit(team.eve.agent)).status).toBe(404); // outsider
  });

  it('stops working for someone who has been removed from the group', async () => {
    const team = await makeTeam();
    const made = (await create(team.rahul.agent, payload(team))).body.expense;
    await prisma.groupMember.delete({ where: { userId_groupId: { userId: team.rahul.user.id, groupId: team.group.id } } });
    const res = await team.rahul.agent.put(`/api/expenses/${made.id}`).send({
      description: 'Sneaky', amount: 10000, paidById: team.alex.user.id, date: '2026-11-06', splitType: 'EQUAL', participants: ids(team.alex),
    });
    expect(res.status).toBe(404);
  });

  it('cannot move an expense to another group', async () => {
    const team = await makeTeam();
    const made = (await create(team.alex.agent, payload(team))).body.expense;
    const other = (await team.alex.agent.post('/api/groups').send({ name: 'Other' })).body.group;
    const res = await team.alex.agent.put(`/api/expenses/${made.id}`).send({
      ...payload(team), groupId: other.id,
    });
    expect(res.status).toBe(400);
    expect((await prisma.expense.findUnique({ where: { id: made.id } })).groupId).toBe(team.group.id);
  });

  it('leaves everything untouched when the new split is invalid', async () => {
    const team = await makeTeam();
    const made = (await create(team.alex.agent, payload(team))).body.expense;
    const res = await team.alex.agent.put(`/api/expenses/${made.id}`).send({
      description: 'Broken', amount: 10000, paidById: team.alex.user.id, date: '2026-11-06', splitType: 'EXACT',
      participants: [{ userId: team.alex.user.id, value: 1 }, { userId: team.rahul.user.id, value: 1 }],
    });

    expect(res.status).toBe(400);
    const row = await prisma.expense.findUnique({ where: { id: made.id } });
    expect(row.description).toBe('Beach shack dinner');
    const splits = await prisma.expenseSplit.findMany({ where: { expenseId: made.id } });
    expect(splits.map((s) => s.amount).sort()).toEqual([3333, 3333, 3334]);
    expect(await prisma.activity.count({ where: { action: 'EXPENSE_EDITED' } })).toBe(0);
  });

  it('returns 404 for an expense that does not exist', async () => {
    const team = await makeTeam();
    const { groupId, ...updateBody } = payload(team); // an update never carries a groupId
    expect(groupId).toBeTruthy();
    expect((await team.alex.agent.put('/api/expenses/nope').send(updateBody)).status).toBe(404);
  });
});

describe('DELETE /api/expenses/:id', () => {
  it('removes the expense and its splits, and keeps a snapshot in the activity log', async () => {
    const team = await makeTeam();
    const made = (await create(team.rahul.agent, payload(team))).body.expense;

    const res = await team.rahul.agent.delete(`/api/expenses/${made.id}`);
    expect(res.status).toBe(200);
    expect(await prisma.expense.count()).toBe(0);
    expect(await prisma.expenseSplit.count()).toBe(0);
    expect((await team.rahul.agent.get(`/api/expenses/${made.id}`)).status).toBe(404);

    const activity = await prisma.activity.findFirst({ where: { action: 'EXPENSE_DELETED' } });
    expect(activity.description).toBe('Rahul deleted “Beach shack dinner”');
    expect(activity.metadata).toMatchObject({ expenseId: made.id, amount: 10000, description: 'Beach shack dinner', date: '2026-11-06' });
    expect((await team.alex.agent.get(`/api/groups/${team.group.id}`)).body.group.totalExpenses).toBe(0);
  });

  it('lets an admin delete anyone’s expense, but not another member', async () => {
    const team = await makeTeam();
    const made = (await create(team.rahul.agent, payload(team))).body.expense;

    expect((await team.aman.agent.delete(`/api/expenses/${made.id}`)).status).toBe(403);
    expect((await team.eve.agent.delete(`/api/expenses/${made.id}`)).status).toBe(404);
    expect(await prisma.expense.count()).toBe(1);
    expect((await team.priya.agent.delete(`/api/expenses/${made.id}`)).status).toBe(200);
  });

  it('needs a login', async () => {
    const team = await makeTeam();
    const made = (await create(team.alex.agent, payload(team))).body.expense;
    expect((await request(app).delete(`/api/expenses/${made.id}`)).status).toBe(401);
  });
});

describe('GET /api/expenses (list)', () => {
  it('shows only expenses from the user’s own groups, with their share of each', async () => {
    const team = await makeTeam();
    await seed(team, { description: 'Dinner', amount: 9000, splitWith: [team.alex, team.rahul, team.aman] });
    await seed(team, { description: 'Taxi', amount: 4000, splitWith: [team.alex, team.aman] });

    const evesGroup = (await team.eve.agent.post('/api/groups').send({ name: 'Eve only' })).body.group;
    await prisma.expense.create({ data: { description: 'Secret', amount: 500, paidById: team.eve.user.id, createdById: team.eve.user.id, groupId: evesGroup.id, splitType: 'EQUAL', date: new Date('2026-11-01') } });

    const mine = await team.rahul.agent.get('/api/expenses');
    expect(mine.status).toBe(200);
    expect(mine.body.expenses.map((e) => e.description).sort()).toEqual(['Dinner', 'Taxi']);
    expect(mine.body.expenses.find((e) => e.description === 'Dinner').yourShare).toBe(3000);
    expect(mine.body.expenses.find((e) => e.description === 'Taxi').yourShare).toBe(0); // not in that split
    expect(mine.body.expenses[0]).toMatchObject({ currency: 'INR', groupName: 'Goa Trip 2026' });

    const eves = await team.eve.agent.get('/api/expenses');
    expect(eves.body.expenses.map((e) => e.description)).toEqual(['Secret']);
  });

  it('paginates without repeating or skipping anything', async () => {
    const team = await makeTeam();
    for (let i = 1; i <= 25; i += 1) {
      await seed(team, { description: `Expense ${String(i).padStart(2, '0')}`, amount: i * 100, date: '2026-11-01' });
    }
    const page = (n, size = 10) => team.alex.agent.get(`/api/expenses?page=${n}&pageSize=${size}&sortBy=amount&order=asc`);

    const [p1, p2, p3, p4] = [await page(1), await page(2), await page(3), await page(4)];
    expect(p1.body.pagination).toEqual({ page: 1, pageSize: 10, total: 25, totalPages: 3 });
    expect(p1.body.expenses).toHaveLength(10);
    expect(p2.body.expenses).toHaveLength(10);
    expect(p3.body.expenses).toHaveLength(5);
    expect(p4.body.expenses).toEqual([]); // past the end

    const all = [...p1.body.expenses, ...p2.body.expenses, ...p3.body.expenses].map((e) => e.amount);
    expect(all).toEqual(Array.from({ length: 25 }, (_, i) => (i + 1) * 100)); // each exactly once, in order
  });

  it('sorts by amount, date or description, both ways', async () => {
    const team = await makeTeam();
    await seed(team, { description: 'Bravo', amount: 300, date: '2026-11-02' });
    await seed(team, { description: 'Alpha', amount: 100, date: '2026-11-03' });
    await seed(team, { description: 'Charlie', amount: 200, date: '2026-11-01' });
    const names = async (query) => (await team.alex.agent.get(`/api/expenses?${query}`)).body.expenses.map((e) => e.description);

    expect(await names('sortBy=amount&order=asc')).toEqual(['Alpha', 'Charlie', 'Bravo']);
    expect(await names('sortBy=amount&order=desc')).toEqual(['Bravo', 'Charlie', 'Alpha']);
    expect(await names('sortBy=date&order=desc')).toEqual(['Alpha', 'Bravo', 'Charlie']);
    expect(await names('sortBy=date&order=asc')).toEqual(['Charlie', 'Bravo', 'Alpha']);
    expect(await names('sortBy=description&order=asc')).toEqual(['Alpha', 'Bravo', 'Charlie']);
    expect(await names('')).toEqual(['Alpha', 'Bravo', 'Charlie']); // newest date first by default
  });

  it('searches descriptions, ignoring letter case', async () => {
    const team = await makeTeam();
    await seed(team, { description: 'Beach shack dinner' });
    await seed(team, { description: 'DINNER at the hotel' });
    await seed(team, { description: 'Scooter rental' });
    const res = await team.alex.agent.get('/api/expenses?search=dinner');
    expect(res.body.expenses.map((e) => e.description).sort()).toEqual(['Beach shack dinner', 'DINNER at the hotel']);
    expect(res.body.pagination.total).toBe(2);
  });

  it('filters by group, category and who paid', async () => {
    const team = await makeTeam();
    await seed(team, { description: 'Food by Alex', category: 'FOOD', paidBy: team.alex });
    await seed(team, { description: 'Travel by Alex', category: 'TRAVEL', paidBy: team.alex });
    await seed(team, { description: 'Food by Rahul', category: 'FOOD', paidBy: team.rahul });
    const names = async (query) => (await team.alex.agent.get(`/api/expenses?${query}`)).body.expenses.map((e) => e.description).sort();

    expect(await names('category=FOOD')).toEqual(['Food by Alex', 'Food by Rahul']);
    expect(await names(`paidById=${team.rahul.user.id}`)).toEqual(['Food by Rahul']);
    expect(await names(`category=FOOD&paidById=${team.alex.user.id}`)).toEqual(['Food by Alex']);
    expect(await names(`groupId=${team.group.id}`)).toHaveLength(3);
  });

  it('filters by a date range, including both end dates', async () => {
    const team = await makeTeam();
    for (const date of ['2026-11-01', '2026-11-05', '2026-11-10', '2026-11-11']) await seed(team, { description: date, date });
    const names = async (query) => (await team.alex.agent.get(`/api/expenses?${query}&sortBy=date&order=asc`)).body.expenses.map((e) => e.description);

    expect(await names('from=2026-11-05&to=2026-11-10')).toEqual(['2026-11-05', '2026-11-10']);
    expect(await names('from=2026-11-10')).toEqual(['2026-11-10', '2026-11-11']);
    expect(await names('to=2026-11-01')).toEqual(['2026-11-01']);
  });

  it('does not leak other groups when filtering by a group the user is not in', async () => {
    const team = await makeTeam();
    await seed(team, { description: 'Private' });
    const res = await team.eve.agent.get(`/api/expenses?groupId=${team.group.id}`);
    expect(res.status).toBe(200);
    expect(res.body.expenses).toEqual([]);
    expect(res.body.pagination.total).toBe(0);
  });

  it('ignores blank filters, and rejects bad ones', async () => {
    const team = await makeTeam();
    await seed(team);
    const blank = await team.alex.agent.get('/api/expenses?search=&groupId=&category=&from=&to=&page=');
    expect(blank.status).toBe(200);
    expect(blank.body.expenses).toHaveLength(1);

    for (const query of ['page=0', 'page=abc', 'pageSize=101', 'pageSize=0', 'category=FUN', 'sortBy=password', 'order=sideways', 'from=2026-13-01', 'from=2026-11-10&to=2026-11-01']) {
      const res = await team.alex.agent.get(`/api/expenses?${query}`);
      expect(res.status, query).toBe(400);
    }
  });

  it('needs a login', async () => {
    expect((await request(app).get('/api/expenses')).status).toBe(401);
  });
});

describe('expenses and group membership', () => {
  it('stop a member who has expenses from leaving, and stop the group being deleted', async () => {
    const team = await makeTeam();
    await create(team.rahul.agent, payload(team));

    expect((await team.rahul.agent.post(`/api/groups/${team.group.id}/leave`)).status).toBe(409); // paid-in or shared in an expense
    expect((await team.alex.agent.delete(`/api/groups/${team.group.id}/members/${team.rahul.user.id}`)).status).toBe(409);
    expect((await team.alex.agent.delete(`/api/groups/${team.group.id}`)).status).toBe(409);
    expect((await team.priya.agent.post(`/api/groups/${team.group.id}/leave`)).status).toBe(200); // Priya is in no expense
  });

  it('reflect in the group list total', async () => {
    const team = await makeTeam();
    await create(team.alex.agent, payload(team, { amount: 150050 }));
    await create(team.alex.agent, payload(team, { amount: 90000, description: 'Taxi' }));
    const list = await team.alex.agent.get('/api/groups');
    expect(list.body.groups[0].totalExpenses).toBe(240050);
  });
});

// Proof that each write is all-or-nothing: the last step (the activity log entry) is made to
// fail on purpose, and nothing else may have been saved.
describe('atomic writes', () => {
  function failActivityLogOnce() {
    const original = prisma.$transaction.bind(prisma);
    vi.spyOn(prisma, '$transaction').mockImplementationOnce((work) =>
      original((tx) =>
        work(
          new Proxy(tx, {
            get: (target, name) =>
              name === 'activity' ? { create: () => Promise.reject(new Error('simulated failure')) } : target[name],
          })
        )
      )
    );
  }

  it('creating: a failure at the end leaves no expense and no splits behind', async () => {
    const team = await makeTeam();
    failActivityLogOnce();
    const res = await create(team.alex.agent, payload(team));

    expect(res.status).toBe(500);
    expect(await prisma.expense.count()).toBe(0);
    expect(await prisma.expenseSplit.count()).toBe(0);
  });

  it('editing: a failure at the end keeps the old details and the old splits', async () => {
    const team = await makeTeam();
    const made = (await create(team.alex.agent, payload(team))).body.expense;

    failActivityLogOnce();
    const res = await team.alex.agent.put(`/api/expenses/${made.id}`).send({
      description: 'New text', amount: 20000, paidById: team.alex.user.id, date: '2026-11-06', splitType: 'EQUAL', participants: ids(team.alex, team.rahul),
    });

    expect(res.status).toBe(500);
    const row = await prisma.expense.findUnique({ where: { id: made.id } });
    expect(row).toMatchObject({ description: 'Beach shack dinner', amount: 10000 });
    const splits = await prisma.expenseSplit.findMany({ where: { expenseId: made.id } });
    expect(splits.map((s) => s.amount).sort()).toEqual([3333, 3333, 3334]);
  });

  it('deleting: a failure at the end keeps the expense', async () => {
    const team = await makeTeam();
    const made = (await create(team.alex.agent, payload(team))).body.expense;

    failActivityLogOnce();
    const res = await team.alex.agent.delete(`/api/expenses/${made.id}`);

    expect(res.status).toBe(500);
    expect(await prisma.expense.count()).toBe(1);
    expect(await prisma.expenseSplit.count()).toBe(3);
  });
});