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
async function makeTeam(currency = 'INR') {
  const alex = await createUser(app, 'Alex');
  const rahul = await createUser(app, 'Rahul');
  const aman = await createUser(app, 'Aman');
  const eve = await createUser(app, 'Eve');

  const group = (await alex.agent.post('/api/groups').send({ name: 'Goa Trip 2026', currency })).body.group;
  await addMember(group.id, rahul.user.id);
  await addMember(group.id, aman.user.id);

  const base = Date.now() - 100_000;
  for (const [index, person] of [alex, rahul, aman].entries()) {
    await prisma.groupMember.update({
      where: { userId_groupId: { userId: person.user.id, groupId: group.id } },
      data: { joinedAt: new Date(base + index * 1000) },
    });
  }
  return { alex, rahul, aman, eve, group };
}

async function addExpense(team, payer, amount, people, groupId = team.group.id) {
  const res = await payer.agent.post('/api/expenses').send({
    groupId,
    description: 'Shared expense',
    amount,
    paidById: payer.user.id,
    date: '2026-11-06',
    splitType: 'EQUAL',
    participants: people.map((person) => ({ userId: person.user.id })),
  });
  expect(res.status).toBe(201);
  return res.body.expense;
}

// The example from the spec: Alex paid 1500, Rahul 900, Aman 600, each shared by all three.
async function addSpecExpenses(team) {
  const all = [team.alex, team.rahul, team.aman];
  await addExpense(team, team.alex, 150000, all);
  await addExpense(team, team.rahul, 90000, all);
  await addExpense(team, team.aman, 60000, all);
}

const pay = (team, from, to, amount, status = 'COMPLETED') =>
  prisma.settlement.create({
    data: { groupId: team.group.id, paidById: from.user.id, paidToId: to.user.id, amount, status, date: new Date('2026-11-10') },
  });

const balancesOf = (agent, team) => agent.get(`/api/groups/${team.group.id}/balances`);

describe('GET /api/groups/:id/balances', () => {
  it('shows every member’s balance in join order, and who owes whom', async () => {
    const team = await makeTeam();
    await addSpecExpenses(team);
    const res = await balancesOf(team.alex.agent, team);

    expect(res.status).toBe(200);
    const { balances } = res.body;
    expect(balances.currency).toBe('INR');
    expect(balances.members.map((m) => [m.name, m.balance])).toEqual([['Alex', 50000], ['Rahul', -10000], ['Aman', -40000]]);
    expect(balances.members.reduce((sum, m) => sum + m.balance, 0)).toBe(0);
    expect(balances.myBalance).toBe(50000);
    expect(balances.owedToYou.map((p) => [p.name, p.amount]).sort((a, b) => a[1] - b[1])).toEqual([['Rahul', 10000], ['Aman', 40000]]);
    expect(balances.youOwe).toEqual([]);
    expect(balances.settledUp).toBe(false);
  });

  it('shows a member what they owe', async () => {
    const team = await makeTeam();
    await addSpecExpenses(team);
    const { balances } = (await balancesOf(team.rahul.agent, team)).body;

    expect(balances.myBalance).toBe(-10000);
    expect(balances.youOwe).toEqual([{ userId: team.alex.user.id, name: 'Alex', amount: 10000 }]);
    expect(balances.owedToYou).toEqual([]);
  });

  it('applies payments and ignores cancelled ones', async () => {
    const team = await makeTeam();
    await addSpecExpenses(team);
    await pay(team, team.rahul, team.alex, 4000);
    await pay(team, team.aman, team.alex, 40000, 'VOIDED');

    const { balances } = (await balancesOf(team.alex.agent, team)).body;
    expect(balances.members.map((m) => m.balance)).toEqual([46000, -6000, -40000]);
  });

  it('says settled up once everyone has paid what they owe', async () => {
    const team = await makeTeam();
    await addSpecExpenses(team);
    await pay(team, team.rahul, team.alex, 10000);
    await pay(team, team.aman, team.alex, 40000);

    const { balances } = (await balancesOf(team.alex.agent, team)).body;
    expect(balances.settledUp).toBe(true);
    expect(balances.owedToYou).toEqual([]);

    const plan = (await team.alex.agent.get(`/api/groups/${team.group.id}/simplified-settlements`)).body.settlements;
    expect(plan).toMatchObject({ settledUp: true, transfers: [] });
  });

  it('is hidden from outsiders and needs a login', async () => {
    const team = await makeTeam();
    for (const path of [`/api/groups/${team.group.id}/balances`, `/api/groups/${team.group.id}/simplified-settlements`]) {
      expect((await team.eve.agent.get(path)).status).toBe(404);
      expect((await request(app).get(path)).status).toBe(401);
    }
    expect((await request(app).get('/api/balances')).status).toBe(401);
  });
});

describe('GET /api/groups/:id/simplified-settlements', () => {
  it('suggests the fewest payments, with names', async () => {
    const team = await makeTeam();
    await addSpecExpenses(team);
    const res = await team.rahul.agent.get(`/api/groups/${team.group.id}/simplified-settlements`);

    expect(res.status).toBe(200);
    expect(res.body.settlements).toEqual({
      currency: 'INR',
      settledUp: false,
      transfers: [
        { fromId: team.rahul.user.id, fromName: 'Rahul', toId: team.alex.user.id, toName: 'Alex', amount: 10000 },
        { fromId: team.aman.user.id, fromName: 'Aman', toId: team.alex.user.id, toName: 'Alex', amount: 40000 },
      ],
    });
  });
});

describe('GET /api/balances (across all groups)', () => {
  it('summarises per currency, with the people and the group on each line', async () => {
    const team = await makeTeam('INR');
    await addSpecExpenses(team);

    const usGroup = (await team.alex.agent.post('/api/groups').send({ name: 'US Trip', currency: 'USD' })).body.group;
    await addMember(usGroup.id, team.rahul.user.id);
    await addExpense(team, team.rahul, 3000, [team.alex, team.rahul], usGroup.id); // Alex owes Rahul 1500

    const res = await team.alex.agent.get('/api/balances');
    expect(res.status).toBe(200);
    expect(res.body.summaries).toEqual([
      { currency: 'INR', youOwe: 0, owedToYou: 50000, net: 50000, totalGroupExpenses: 300000 },
      { currency: 'USD', youOwe: 1500, owedToYou: 0, net: -1500, totalGroupExpenses: 3000 },
    ]);
    expect(res.body.groups.map((g) => [g.name, g.currency, g.myBalance])).toEqual([
      ['Goa Trip 2026', 'INR', 50000],
      ['US Trip', 'USD', -1500],
    ]);
    expect(res.body.owedToYou.map((p) => [p.name, p.groupName, p.amount])).toEqual([
      ['Aman', 'Goa Trip 2026', 40000],
      ['Rahul', 'Goa Trip 2026', 10000],
    ]);
    expect(res.body.youOwe).toEqual([
      { userId: team.rahul.user.id, name: 'Rahul', amount: 1500, groupId: usGroup.id, groupName: 'US Trip', currency: 'USD' },
    ]);
  });

  it('is empty for someone with no groups', async () => {
    const team = await makeTeam();
    const res = await team.eve.agent.get('/api/balances');
    expect(res.body).toEqual({ summaries: [], groups: [], owedToYou: [], youOwe: [] });
  });
});

describe('balances decide who may leave, be removed, or delete a group', () => {
  it('a member who owes money cannot leave until they have paid up', async () => {
    const team = await makeTeam();
    await addSpecExpenses(team);

    expect((await team.rahul.agent.post(`/api/groups/${team.group.id}/leave`)).status).toBe(409);
    await pay(team, team.rahul, team.alex, 10000);
    expect((await team.rahul.agent.post(`/api/groups/${team.group.id}/leave`)).status).toBe(200);
  });

  it('a member cannot be removed while they owe or are owed, but can be once square', async () => {
    const team = await makeTeam();
    await addSpecExpenses(team);
    const remove = () => team.alex.agent.delete(`/api/groups/${team.group.id}/members/${team.rahul.user.id}`);

    expect((await remove()).status).toBe(409);
    await pay(team, team.rahul, team.alex, 10000);
    expect((await remove()).status).toBe(200);
  });

  it('a group can be deleted only when every balance is zero', async () => {
    const team = await makeTeam();
    await addSpecExpenses(team);
    const del = () => team.alex.agent.delete(`/api/groups/${team.group.id}`);

    expect((await del()).status).toBe(409);
    expect(await prisma.group.count()).toBe(1);

    await pay(team, team.rahul, team.alex, 10000);
    await pay(team, team.aman, team.alex, 40000);
    expect((await del()).status).toBe(200);
    expect(await prisma.group.count()).toBe(0);
    expect(await prisma.expense.count()).toBe(0);
    expect(await prisma.settlement.count()).toBe(0);
  });
});