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

// The spec example: Alex +500, Rahul −100, Aman −400. Alex owns the group; Eve is not in it.
async function makeTeam() {
  const alex = await createUser(app, 'Alex');
  const rahul = await createUser(app, 'Rahul');
  const aman = await createUser(app, 'Aman');
  const eve = await createUser(app, 'Eve');

  const group = (await alex.agent.post('/api/groups').send({ name: 'Goa Trip 2026', currency: 'INR' })).body.group;
  await addMember(group.id, rahul.user.id);
  await addMember(group.id, aman.user.id);

  const base = Date.now() - 100_000;
  for (const [index, person] of [alex, rahul, aman].entries()) {
    await prisma.groupMember.update({
      where: { userId_groupId: { userId: person.user.id, groupId: group.id } },
      data: { joinedAt: new Date(base + index * 1000) },
    });
  }

  const team = { alex, rahul, aman, eve, group };
  const all = [alex, rahul, aman];
  for (const [payer, amount] of [[alex, 150000], [rahul, 90000], [aman, 60000]]) {
    const res = await payer.agent.post('/api/expenses').send({
      groupId: group.id,
      description: 'Shared expense',
      amount,
      paidById: payer.user.id,
      date: '2026-11-06',
      splitType: 'EQUAL',
      participants: all.map((person) => ({ userId: person.user.id })),
    });
    expect(res.status).toBe(201);
  }
  return team;
}

const body = (team, from, to, amount, extra = {}) => ({
  groupId: team.group.id,
  paidById: from.user.id,
  paidToId: to.user.id,
  amount,
  paymentMethod: 'UPI',
  date: '2026-11-10',
  ...extra,
});
const record = (team, by, from, to, amount, extra) => by.agent.post('/api/settlements').send(body(team, from, to, amount, extra));
const balancesOf = async (team, who) =>
  Object.fromEntries((await who.agent.get(`/api/groups/${team.group.id}/balances`)).body.balances.members.map((m) => [m.name, m.balance]));
const makeAdmin = (team, person) =>
  prisma.groupMember.update({ where: { userId_groupId: { userId: person.user.id, groupId: team.group.id } }, data: { role: 'ADMIN' } });

describe('POST /api/settlements', () => {
  it('records a payment and updates the balances', async () => {
    const team = await makeTeam();
    const res = await record(team, team.rahul, team.rahul, team.alex, 10000, { notes: ' via GPay ' });

    expect(res.status).toBe(201);
    expect(res.body.settlement).toMatchObject({
      groupId: team.group.id,
      groupName: 'Goa Trip 2026',
      currency: 'INR',
      paidBy: { id: team.rahul.user.id, name: 'Rahul' },
      paidTo: { id: team.alex.user.id, name: 'Alex' },
      amount: 10000,
      paymentMethod: 'UPI',
      status: 'COMPLETED',
      date: '2026-11-10',
      notes: 'via GPay',
      canVoid: true,
    });
    expect(await balancesOf(team, team.alex)).toEqual({ Alex: 40000, Rahul: 0, Aman: -40000 });
  });

  it('lets the receiver record it too, and notes an activity entry', async () => {
    const team = await makeTeam();
    expect((await record(team, team.alex, team.aman, team.alex, 40000)).status).toBe(201);
    expect(await prisma.activity.count({ where: { action: 'SETTLEMENT_RECORDED' } })).toBe(1);
  });

  it('refuses a member who is neither the payer nor the receiver, but lets an admin', async () => {
    const team = await makeTeam();
    expect((await record(team, team.aman, team.rahul, team.alex, 10000)).status).toBe(403);
    expect(await prisma.settlement.count()).toBe(0);

    await makeAdmin(team, team.aman);
    expect((await record(team, team.aman, team.rahul, team.alex, 10000)).status).toBe(201);
  });

  it('allows exactly the limit, and refuses one paisa more', async () => {
    const team = await makeTeam();
    const over = await record(team, team.rahul, team.rahul, team.alex, 10001);
    expect(over.status).toBe(400);
    expect(over.body.errors.amount).toMatch(/the most that can be recorded is 100\.00/i);
    expect(await prisma.settlement.count()).toBe(0);

    expect((await record(team, team.rahul, team.rahul, team.alex, 10000)).status).toBe(201);
  });

  it('refuses a payment from someone who owes nothing, or to someone who is owed nothing', async () => {
    const team = await makeTeam();
    const fromCreditor = await record(team, team.alex, team.alex, team.rahul, 100);
    expect(fromCreditor.status).toBe(400);
    expect(fromCreditor.body.errors.paidById).toMatch(/Alex doesn’t owe anything/);

    const toDebtor = await record(team, team.rahul, team.rahul, team.aman, 100);
    expect(toDebtor.status).toBe(400);
    expect(toDebtor.body.errors.paidToId).toMatch(/Aman isn’t owed anything/);
  });

  it('validates the request', async () => {
    const team = await makeTeam();
    for (const [change, field] of [
      [{ amount: 0 }, 'amount'],
      [{ amount: 1.5 }, 'amount'],
      [{ amount: '100' }, 'amount'],
      [{ date: '2026-02-30' }, 'date'],
      [{ paymentMethod: 'CHEQUE' }, 'paymentMethod'],
      [{ notes: 'x'.repeat(301) }, 'notes'],
      [{ paidToId: team.rahul.user.id }, 'paidToId'], // paying yourself
    ]) {
      const res = await team.rahul.agent.post('/api/settlements').send(body(team, team.rahul, team.alex, 100, change));
      expect(res.status, JSON.stringify(change)).toBe(400);
      expect(res.body.errors[field], JSON.stringify(change)).toBeTruthy();
    }
    expect(await prisma.settlement.count()).toBe(0);
  });

  it('refuses people who are not in the group, and hides the group from outsiders', async () => {
    const team = await makeTeam();
    const notMember = await record(team, team.alex, team.eve, team.alex, 100);
    expect(notMember.status).toBe(400);
    expect(notMember.body.errors.paidById).toBeTruthy();

    expect((await record(team, team.eve, team.rahul, team.alex, 100)).status).toBe(404);
    expect((await request(app).post('/api/settlements').send(body(team, team.rahul, team.alex, 100))).status).toBe(401);
  });

  it('two payments at the same moment cannot both overpay', async () => {
    const team = await makeTeam(); // Rahul owes 100.00 in total
    const results = await Promise.all([
      record(team, team.rahul, team.rahul, team.alex, 6000),
      record(team, team.rahul, team.rahul, team.alex, 6000),
    ]);
    expect(results.map((res) => res.status).sort()).toEqual([201, 400]);
    expect(await prisma.settlement.count()).toBe(1);
    expect((await balancesOf(team, team.alex)).Rahul).toBe(-4000);
  });
});

describe('GET /api/settlements', () => {
  it('lists payments in the caller’s groups, newest first, and nothing for outsiders', async () => {
    const team = await makeTeam();
    await record(team, team.rahul, team.rahul, team.alex, 3000, { date: '2026-11-08' });
    await record(team, team.rahul, team.rahul, team.alex, 4000, { date: '2026-11-12' });

    const res = await team.alex.agent.get('/api/settlements');
    expect(res.status).toBe(200);
    expect(res.body.settlements.map((s) => s.amount)).toEqual([4000, 3000]);
    expect(res.body.pagination).toMatchObject({ page: 1, total: 2, totalPages: 1 });

    expect((await team.eve.agent.get('/api/settlements')).body.settlements).toEqual([]);
    expect((await request(app).get('/api/settlements')).status).toBe(401);
  });

  it('pages, and filters by status and group', async () => {
    const team = await makeTeam();
    const first = (await record(team, team.rahul, team.rahul, team.alex, 3000)).body.settlement;
    await record(team, team.rahul, team.rahul, team.alex, 4000);
    await team.rahul.agent.post(`/api/settlements/${first.id}/void`);

    const paged = await team.alex.agent.get('/api/settlements?pageSize=1&page=2');
    expect(paged.body.settlements).toHaveLength(1);
    expect(paged.body.pagination).toMatchObject({ page: 2, total: 2, totalPages: 2 });

    const voided = await team.alex.agent.get('/api/settlements?status=VOIDED');
    expect(voided.body.settlements.map((s) => s.amount)).toEqual([3000]);
    expect((await team.alex.agent.get(`/api/settlements?groupId=${team.group.id}`)).body.settlements).toHaveLength(2);
    expect((await team.alex.agent.get('/api/settlements?pageSize=500')).status).toBe(400);
  });

  it('shows one payment to members, and hides it from outsiders', async () => {
    const team = await makeTeam();
    const { settlement } = (await record(team, team.rahul, team.rahul, team.alex, 5000)).body;
    expect((await team.aman.agent.get(`/api/settlements/${settlement.id}`)).body.settlement).toMatchObject({ amount: 5000, canVoid: false });
    expect((await team.eve.agent.get(`/api/settlements/${settlement.id}`)).status).toBe(404);
    expect((await team.alex.agent.get('/api/settlements/nope')).status).toBe(404);
  });
});

describe('POST /api/settlements/:id/void', () => {
  async function paid(team) {
    return (await record(team, team.rahul, team.rahul, team.alex, 10000)).body.settlement;
  }

  it('cancels a payment, brings the debt back, and keeps it in the history', async () => {
    const team = await makeTeam();
    const settlement = await paid(team);
    expect((await balancesOf(team, team.alex)).Rahul).toBe(0);

    const res = await team.rahul.agent.post(`/api/settlements/${settlement.id}/void`);
    expect(res.status).toBe(200);
    expect(res.body.settlement).toMatchObject({ status: 'VOIDED', canVoid: false });
    expect(await balancesOf(team, team.alex)).toEqual({ Alex: 50000, Rahul: -10000, Aman: -40000 });
    expect(await prisma.settlement.count()).toBe(1); // never deleted
    expect(await prisma.activity.count({ where: { action: 'SETTLEMENT_VOIDED' } })).toBe(1);

    // the debt is back, so the payment can be recorded again
    expect((await record(team, team.rahul, team.rahul, team.alex, 10000)).status).toBe(201);
  });

  it('cannot be cancelled twice', async () => {
    const team = await makeTeam();
    const settlement = await paid(team);
    await team.rahul.agent.post(`/api/settlements/${settlement.id}/void`);
    expect((await team.rahul.agent.post(`/api/settlements/${settlement.id}/void`)).status).toBe(409);
  });

  it('can be cancelled by either person involved or an admin, but not by another member', async () => {
    const team = await makeTeam();
    const settlement = await paid(team);
    expect((await team.aman.agent.post(`/api/settlements/${settlement.id}/void`)).status).toBe(403);

    await makeAdmin(team, team.aman);
    expect((await team.aman.agent.post(`/api/settlements/${settlement.id}/void`)).status).toBe(200);

    const second = await paid(team);
    expect((await team.alex.agent.post(`/api/settlements/${second.id}/void`)).status).toBe(200); // the receiver
  });

  it('cannot be cancelled once one of the two has left the group', async () => {
    const team = await makeTeam();
    const settlement = await paid(team); // Rahul is now square, so he may leave
    expect((await team.rahul.agent.post(`/api/groups/${team.group.id}/leave`)).status).toBe(200);

    const res = await team.alex.agent.post(`/api/settlements/${settlement.id}/void`);
    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/both people must still be in the group/i);
  });

  it('hides payments from outsiders and unknown ids', async () => {
    const team = await makeTeam();
    const settlement = await paid(team);
    expect((await team.eve.agent.post(`/api/settlements/${settlement.id}/void`)).status).toBe(404);
    expect((await team.alex.agent.post('/api/settlements/nope/void')).status).toBe(404);
    expect((await request(app).post(`/api/settlements/${settlement.id}/void`)).status).toBe(401);
  });
});