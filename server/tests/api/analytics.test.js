import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import app from '../../src/app.js';
import { prisma } from '../../src/config/db.js';
import { resetDatabase, createUser, addMember } from '../helpers.js';

beforeEach(resetDatabase);
afterAll(async () => {
  await resetDatabase();
  await prisma.$disconnect();
});

async function addExpense(group, payer, amount, date, category, people) {
  const res = await payer.agent.post('/api/expenses').send({
    groupId: group.id,
    description: 'Shared expense',
    amount,
    paidById: payer.user.id,
    date,
    category,
    splitType: 'EQUAL',
    participants: people.map((person) => ({ userId: person.user.id })),
  });
  expect(res.status).toBe(201);
}

// Alex paid 1500 for food (31 Oct), Rahul 900 for travel (1 Nov), Aman 600 for food (15 Nov),
// each shared equally by all three.
async function makeTeam() {
  const alex = await createUser(app, 'Alex');
  const rahul = await createUser(app, 'Rahul');
  const aman = await createUser(app, 'Aman');
  const eve = await createUser(app, 'Eve');
  const group = (await alex.agent.post('/api/groups').send({ name: 'Goa Trip 2026', currency: 'INR' })).body.group;
  await addMember(group.id, rahul.user.id);
  await addMember(group.id, aman.user.id);
  const all = [alex, rahul, aman];
  await addExpense(group, alex, 150000, '2026-10-31', 'FOOD', all);
  await addExpense(group, rahul, 90000, '2026-11-01', 'TRAVEL', all);
  await addExpense(group, aman, 60000, '2026-11-15', 'FOOD', all);
  return { alex, rahul, aman, eve, group };
}

describe('GET /api/analytics', () => {
  it('needs a login', async () => {
    expect((await request(app).get('/api/analytics')).status).toBe(401);
  });

  it('totals the spending by month, category and person', async () => {
    const team = await makeTeam();
    const res = await team.alex.agent.get('/api/analytics');

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ currency: 'INR', currencies: ['INR'], groupId: null });
    expect(res.body.totals).toEqual({ spent: 300000, yourShare: 100000, youPaid: 150000, expenseCount: 3 });
    expect(res.body.monthly).toEqual([
      { month: '2026-10', spent: 150000, yourShare: 50000 },
      { month: '2026-11', spent: 150000, yourShare: 50000 },
    ]);
    expect(res.body.categories.map((c) => [c.category, c.spent, c.sharePercent])).toEqual([['FOOD', 210000, 7000], ['TRAVEL', 90000, 3000]]);
    expect(res.body.members.map((m) => [m.name, m.paid, m.share, m.net])).toEqual([
      ['Alex', 150000, 100000, 50000],
      ['Rahul', 90000, 100000, -10000],
      ['Aman', 60000, 100000, -40000],
    ]);
  });

  it('shows a member their own share', async () => {
    const team = await makeTeam();
    const res = await team.rahul.agent.get('/api/analytics');
    expect(res.body.totals).toEqual({ spent: 300000, yourShare: 100000, youPaid: 90000, expenseCount: 3 });
  });

  it('keeps currencies apart', async () => {
    const team = await makeTeam();
    const us = (await team.alex.agent.post('/api/groups').send({ name: 'US Trip', currency: 'USD' })).body.group;
    await addExpense(us, team.alex, 3000, '2026-11-10', 'SHOPPING', [team.alex]);

    const inr = await team.alex.agent.get('/api/analytics');
    expect(inr.body.currencies).toEqual(['INR', 'USD']);
    expect(inr.body.totals.spent).toBe(300000);

    const usd = await team.alex.agent.get('/api/analytics?currency=USD');
    expect(usd.body).toMatchObject({ currency: 'USD' });
    expect(usd.body.totals.spent).toBe(3000);
  });

  it('narrows to one group, and hides groups that are not yours', async () => {
    const team = await makeTeam();
    const mine = await team.alex.agent.get(`/api/analytics?groupId=${team.group.id}`);
    expect(mine.status).toBe(200);
    expect(mine.body.groupId).toBe(team.group.id);

    expect((await team.eve.agent.get(`/api/analytics?groupId=${team.group.id}`)).status).toBe(404);
    expect((await team.eve.agent.get('/api/analytics')).body).toMatchObject({ currencies: [], totals: { spent: 0 }, monthly: [] });
  });

  it('filters by date, inclusive at both ends', async () => {
    const team = await makeTeam();
    const november = await team.alex.agent.get('/api/analytics?from=2026-11-01&to=2026-11-30');
    expect(november.body.totals.spent).toBe(150000);
    expect(november.body.monthly.map((m) => m.month)).toEqual(['2026-11']);

    const october = await team.alex.agent.get('/api/analytics?to=2026-10-31');
    expect(october.body.totals.spent).toBe(150000);
  });

  it('refuses bad filters', async () => {
    const team = await makeTeam();
    for (const query of ['currency=inr', 'from=2026-13-01', 'from=2026-11-30&to=2026-11-01']) {
      expect((await team.alex.agent.get(`/api/analytics?${query}`)).status, query).toBe(400);
    }
  });
});