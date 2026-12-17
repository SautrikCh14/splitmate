import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import app from '../../src/app.js';
import { prisma } from '../../src/config/db.js';
import { addDays, anchorDayOf, nextOccurrence } from '../../src/utils/recurrence.js';
import { resetDatabase, createUser, addMember } from '../helpers.js';

beforeEach(resetDatabase);
afterAll(async () => {
  await resetDatabase();
  await prisma.$disconnect();
});

const today = () => new Date().toISOString().slice(0, 10);
const asDate = (iso) => new Date(`${iso}T00:00:00.000Z`);

async function makeTeam() {
  const alex = await createUser(app, 'Alex');
  const rahul = await createUser(app, 'Rahul');
  const aman = await createUser(app, 'Aman');
  const eve = await createUser(app, 'Eve');
  const group = (await alex.agent.post('/api/groups').send({ name: 'Goa Trip 2026', currency: 'INR' })).body.group;
  await addMember(group.id, rahul.user.id);
  await addMember(group.id, aman.user.id);
  await prisma.groupMember.update({
    where: { userId_groupId: { userId: aman.user.id, groupId: group.id } },
    data: { role: 'ADMIN' },
  });
  return { alex, rahul, aman, eve, group };
}

const payload = (team, over = {}) => ({
  groupId: team.group.id,
  description: 'Rent',
  amount: 10000,
  paidById: team.alex.user.id,
  category: 'UTILITIES',
  splitType: 'EQUAL',
  participants: [{ userId: team.alex.user.id }, { userId: team.rahul.user.id }],
  frequency: 'MONTHLY',
  startDate: today(),
  ...over,
});

const seedRow = (team, over = {}) =>
  prisma.recurringExpense.create({
    data: {
      groupId: team.group.id,
      createdById: team.alex.user.id,
      paidById: team.alex.user.id,
      description: 'Subscription',
      amount: 5000,
      category: 'OTHER',
      splitType: 'EQUAL',
      splitConfig: { participants: [{ userId: team.alex.user.id }, { userId: team.rahul.user.id }], anchorDay: 1 },
      frequency: 'DAILY',
      nextDueDate: asDate(addDays(today(), -3)),
      ...over,
    },
  });

const updateBody = (over = {}) => ({
  description: 'Rent',
  amount: 10000,
  paidById: over.paidById,
  category: 'UTILITIES',
  splitType: 'EQUAL',
  participants: over.participants,
  frequency: 'MONTHLY',
  nextDueDate: addDays(today(), 1),
  endDate: null,
  ...over,
});

describe('recurring expenses', () => {
  it('need a login', async () => {
    expect((await request(app).get('/api/recurring')).status).toBe(401);
    expect((await request(app).post('/api/recurring').send({})).status).toBe(401);
  });

  it('create one starting today, making the first expense at once and scheduling the next', async () => {
    const team = await makeTeam();
    const res = await team.alex.agent.post('/api/recurring').send(payload(team));

    expect(res.status).toBe(201);
    expect(res.body.recurring).toMatchObject({
      status: 'ACTIVE',
      description: 'Rent',
      groupName: 'Goa Trip 2026',
      canManage: true,
      nextDueDate: nextOccurrence(today(), 'MONTHLY', anchorDayOf(today())),
    });

    const expenses = await prisma.expense.findMany({ where: { recurringExpenseId: res.body.recurring.id }, include: { splits: true } });
    expect(expenses).toHaveLength(1);
    expect(expenses[0].createdById).toBe(team.alex.user.id);
    expect(expenses[0].splits.map((split) => split.amount).sort()).toEqual([5000, 5000]);
    expect(await prisma.activity.count({ where: { action: 'EXPENSE_ADDED', groupId: team.group.id } })).toBe(1);
  });

  it('wait when they start in the future', async () => {
    const team = await makeTeam();
    const tomorrow = addDays(today(), 1);
    const res = await team.alex.agent.post('/api/recurring').send(payload(team, { startDate: tomorrow }));
    expect(res.status).toBe(201);
    expect(res.body.recurring.nextDueDate).toBe(tomorrow);
    expect(await prisma.expense.count()).toBe(0);
  });

  it('refuse bad setups and outsiders', async () => {
    const team = await makeTeam();
    const post = (over, person = team.alex) => person.agent.post('/api/recurring').send(payload(team, over));

    expect((await post({ frequency: 'HOURLY' })).status).toBe(400);
    expect((await post({ endDate: addDays(today(), -1) })).status).toBe(400);
    const old = await post({ startDate: addDays(today(), -60) });
    expect(old.status).toBe(400);
    expect(old.body.errors.startDate).toBeTruthy();
    const payer = await post({ paidById: team.eve.user.id });
    expect(payer.status).toBe(400);
    expect(payer.body.errors.paidById).toBeTruthy();
    expect((await team.alex.agent.post('/api/recurring').send({ ...payload(team), createdById: team.rahul.user.id })).status).toBe(400);
    expect((await post({}, team.eve)).status).toBe(404);
    expect(await prisma.recurringExpense.count()).toBe(0);
  });

  it('are listed to group members only, with who may manage each', async () => {
    const team = await makeTeam();
    await team.alex.agent.post('/api/recurring').send(payload(team, { startDate: addDays(today(), 1) }));

    const alex = await team.alex.agent.get('/api/recurring');
    const rahul = await team.rahul.agent.get('/api/recurring');
    const aman = await team.aman.agent.get('/api/recurring');
    expect([alex.body.recurring[0].canManage, rahul.body.recurring[0].canManage, aman.body.recurring[0].canManage]).toEqual([true, false, true]);
    expect((await team.eve.agent.get('/api/recurring')).body.recurring).toEqual([]);
  });

  it('catch up on missed occurrences when the list is opened, once, even if opened twice at the same moment', async () => {
    const team = await makeTeam();
    const row = await seedRow(team);

    await Promise.all([team.rahul.agent.get('/api/recurring'), team.alex.agent.get('/api/recurring'), team.aman.agent.get('/api/recurring')]);
    await team.alex.agent.get('/api/recurring');

    const expenses = await prisma.expense.findMany({ where: { recurringExpenseId: row.id }, orderBy: { date: 'asc' } });
    expect(expenses.map((expense) => expense.date.toISOString().slice(0, 10))).toEqual([-3, -2, -1, 0].map((offset) => addDays(today(), offset)));
    const after = await prisma.recurringExpense.findUnique({ where: { id: row.id } });
    expect(after.nextDueDate.toISOString().slice(0, 10)).toBe(addDays(today(), 1));
  });

  it('pause themselves, with a reason, when someone in the split has left', async () => {
    const team = await makeTeam();
    const row = await seedRow(team, { nextDueDate: asDate(addDays(today(), 1)) });
    expect((await team.alex.agent.delete(`/api/groups/${team.group.id}/members/${team.rahul.user.id}`)).status).toBe(200);
    await prisma.recurringExpense.update({ where: { id: row.id }, data: { nextDueDate: asDate(today()) } });

    const list = await team.alex.agent.get('/api/recurring');
    expect(list.body.recurring[0]).toMatchObject({ status: 'PAUSED', pausedReason: 'Everyone in the split must be a member of the group' });
    expect(await prisma.expense.count()).toBe(0);
  });

  it('can be changed, paused, resumed and deleted by their creator or an admin, but not another member', async () => {
    const team = await makeTeam();
    const created = await team.alex.agent.post('/api/recurring').send(payload(team, { startDate: addDays(today(), 1) }));
    const id = created.body.recurring.id;
    const participants = [{ userId: team.alex.user.id }, { userId: team.rahul.user.id }];
    const body = updateBody({ paidById: team.alex.user.id, participants, amount: 12000 });

    expect((await team.rahul.agent.put(`/api/recurring/${id}`).send(body)).status).toBe(403);
    expect((await team.rahul.agent.post(`/api/recurring/${id}/pause`)).status).toBe(403);
    expect((await team.eve.agent.put(`/api/recurring/${id}`).send(body)).status).toBe(404);

    const updated = await team.aman.agent.put(`/api/recurring/${id}`).send(body);
    expect(updated.status).toBe(200);
    expect(updated.body.recurring.amount).toBe(12000);

    expect((await team.alex.agent.post(`/api/recurring/${id}/pause`)).body.recurring.status).toBe('PAUSED');
    expect((await team.alex.agent.post(`/api/recurring/${id}/pause`)).status).toBe(409);
    expect((await team.alex.agent.post(`/api/recurring/${id}/resume`)).body.recurring.status).toBe('ACTIVE');
    expect((await team.alex.agent.post(`/api/recurring/${id}/resume`)).status).toBe(409);

    expect((await team.alex.agent.delete(`/api/recurring/${id}`)).status).toBe(200);
    expect(await prisma.recurringExpense.count()).toBe(0);
  });

  it('keep the expenses they made when deleted, unlinked from the deleted one', async () => {
    const team = await makeTeam();
    const created = await team.alex.agent.post('/api/recurring').send(payload(team));
    expect(await prisma.expense.count()).toBe(1);

    await team.alex.agent.delete(`/api/recurring/${created.body.recurring.id}`);
    const kept = await prisma.expense.findMany();
    expect(kept).toHaveLength(1);
    expect(kept[0].recurringExpenseId).toBeNull();
  });
});