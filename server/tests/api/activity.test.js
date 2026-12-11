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

// Alex adds an expense that Rahul owes half of, then Rahul pays his half back.
async function makeTeam() {
  const alex = await createUser(app, 'Alex');
  const rahul = await createUser(app, 'Rahul');
  const eve = await createUser(app, 'Eve');
  const group = (await alex.agent.post('/api/groups').send({ name: 'Goa Trip 2026', currency: 'INR' })).body.group;
  await addMember(group.id, rahul.user.id);

  const expense = await alex.agent.post('/api/expenses').send({
    groupId: group.id,
    description: 'Beach shack dinner',
    amount: 10000,
    paidById: alex.user.id,
    date: '2026-11-06',
    splitType: 'EQUAL',
    participants: [{ userId: alex.user.id }, { userId: rahul.user.id }],
  });
  expect(expense.status).toBe(201);

  const payment = await rahul.agent.post('/api/settlements').send({
    groupId: group.id,
    paidById: rahul.user.id,
    paidToId: alex.user.id,
    amount: 5000,
    paymentMethod: 'UPI',
    date: '2026-11-10',
  });
  expect(payment.status).toBe(201);

  return { alex, rahul, eve, group };
}

describe('GET /api/activity', () => {
  it('needs a login', async () => {
    expect((await request(app).get('/api/activity')).status).toBe(401);
  });

  it('lists what happened in the person’s groups, newest first, with who and where', async () => {
    const team = await makeTeam();
    const res = await team.alex.agent.get('/api/activity');

    expect(res.status).toBe(200);
    const actions = res.body.activities.map((entry) => entry.action);
    expect(actions.indexOf('SETTLEMENT_RECORDED')).toBeLessThan(actions.indexOf('EXPENSE_ADDED')); // newest first

    const payment = res.body.activities.find((entry) => entry.action === 'SETTLEMENT_RECORDED');
    expect(payment).toMatchObject({ groupId: team.group.id, groupName: 'Goa Trip 2026', actor: { id: team.rahul.user.id, name: 'Rahul' } });
    expect(typeof payment.description).toBe('string');
    expect(payment.description.length).toBeGreaterThan(0);

    const added = res.body.activities.find((entry) => entry.action === 'EXPENSE_ADDED');
    expect(added.actor).toEqual({ id: team.alex.user.id, name: 'Alex' });
    expect(res.body.pagination).toMatchObject({ page: 1, pageSize: 20, totalPages: 1 });
    expect(res.body.pagination.total).toBeGreaterThanOrEqual(2);
  });

  it('shows members the same group activity, and outsiders nothing', async () => {
    const team = await makeTeam();
    const rahul = await team.rahul.agent.get('/api/activity');
    expect(rahul.body.activities.some((entry) => entry.action === 'EXPENSE_ADDED')).toBe(true);

    const eve = await team.eve.agent.get('/api/activity');
    expect(eve.body).toEqual({ activities: [], pagination: { page: 1, pageSize: 20, total: 0, totalPages: 1 } });
  });

  it('narrows to one group, and hides groups that are not yours', async () => {
    const team = await makeTeam();
    const mine = await team.alex.agent.get(`/api/activity?groupId=${team.group.id}`);
    expect(mine.status).toBe(200);
    expect(mine.body.activities.every((entry) => entry.groupId === team.group.id)).toBe(true);

    expect((await team.eve.agent.get(`/api/activity?groupId=${team.group.id}`)).status).toBe(404);
    expect((await team.alex.agent.get('/api/activity?groupId=nope')).status).toBe(404);
  });

  it('pages through the events', async () => {
    const team = await makeTeam();
    const first = await team.alex.agent.get('/api/activity?pageSize=1');
    expect(first.body.activities).toHaveLength(1);
    expect(first.body.pagination.totalPages).toBeGreaterThanOrEqual(2);

    const second = await team.alex.agent.get('/api/activity?pageSize=1&page=2');
    expect(second.body.activities).toHaveLength(1);
    expect(second.body.activities[0].id).not.toBe(first.body.activities[0].id);
  });

  it('stops showing a group’s activity to someone who has left it', async () => {
    const team = await makeTeam();
    await team.rahul.agent.post('/api/settlements').send({
      groupId: team.group.id, paidById: team.rahul.user.id, paidToId: team.alex.user.id, amount: 5000, paymentMethod: 'CASH', date: '2026-11-11',
    }); // Rahul still owes 50.00, so he pays the rest
    expect((await team.rahul.agent.post(`/api/groups/${team.group.id}/leave`)).status).toBe(200);
    expect((await team.rahul.agent.get('/api/activity')).body.activities).toEqual([]);
  });

  it('refuses bad filters', async () => {
    const team = await makeTeam();
    for (const query of ['page=0', 'pageSize=51', 'pageSize=x']) {
      expect((await team.alex.agent.get(`/api/activity?${query}`)).status, query).toBe(400);
    }
  });
});