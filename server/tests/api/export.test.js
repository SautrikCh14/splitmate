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

async function makeTeam() {
  const alex = await createUser(app, 'Alex');
  const rahul = await createUser(app, 'Rahul');
  const eve = await createUser(app, 'Eve');
  const group = (await alex.agent.post('/api/groups').send({ name: 'Goa Trip 2026', currency: 'INR' })).body.group;
  await addMember(group.id, rahul.user.id);

  const people = [{ userId: alex.user.id }, { userId: rahul.user.id }];
  const add = (description, amount, date) =>
    alex.agent.post('/api/expenses').send({
      groupId: group.id,
      description,
      amount,
      paidById: alex.user.id,
      date,
      category: 'FOOD',
      splitType: 'EQUAL',
      participants: people,
    });
  expect((await add('=HYPERLINK("http://evil.example","x")', 10000, '2026-11-06')).status).toBe(201);
  expect((await add('Scooter', 5000, '2026-12-01')).status).toBe(201);

  const payment = await rahul.agent.post('/api/settlements').send({
    groupId: group.id,
    paidById: rahul.user.id,
    paidToId: alex.user.id,
    amount: 3000,
    paymentMethod: 'UPI',
    date: '2026-11-10',
  });
  expect(payment.status).toBe(201);

  return { alex, rahul, eve, group, settlementId: payment.body.settlement.id };
}

const lines = (text) => text.replace('\uFEFF', '').split('\r\n');

describe('the CSV exports', () => {
  it('need a login', async () => {
    expect((await request(app).get('/api/exports/expenses')).status).toBe(401);
    expect((await request(app).get('/api/exports/settlements')).status).toBe(401);
  });

  it('download the expenses as a file, with exact amounts and the formula neutralized', async () => {
    const team = await makeTeam();
    const res = await team.alex.agent.get('/api/exports/expenses');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.headers['content-disposition']).toMatch(/^attachment; filename="splitmate-expenses-\d{4}-\d{2}-\d{2}\.csv"$/);
    expect(res.text.startsWith('\uFEFF')).toBe(true);

    const rows = lines(res.text);
    expect(rows[0]).toBe('Date,Group,Description,Category,Paid by,Amount,Currency,Split type,Split between,Notes,Added by');
    expect(rows).toHaveLength(4);
    expect(rows[1]).toBe('2026-12-01,Goa Trip 2026,Scooter,Food,Alex,50.00,INR,Equal,Alex: 25.00; Rahul: 25.00,,Alex');
    expect(rows[2]).toContain(`"'=HYPERLINK(""http://evil.example"",""x"")"`);
    expect(rows[2]).toContain(',100.00,INR,');
  });

  it('narrow to a date range or a group, and hide groups that are not yours', async () => {
    const team = await makeTeam();
    const november = await team.alex.agent.get('/api/exports/expenses?from=2026-11-01&to=2026-11-30');
    expect(lines(november.text)).toHaveLength(3);
    expect(november.text).not.toContain('Scooter');

    const mine = await team.alex.agent.get(`/api/exports/expenses?groupId=${team.group.id}`);
    expect(mine.status).toBe(200);
    expect((await team.eve.agent.get(`/api/exports/expenses?groupId=${team.group.id}`)).status).toBe(404);

    const eve = await team.eve.agent.get('/api/exports/expenses');
    expect(lines(eve.text)).toHaveLength(2);
  });

  it('download the payments, marking cancelled ones', async () => {
    const team = await makeTeam();
    const before = lines((await team.alex.agent.get('/api/exports/settlements')).text);
    expect(before[0]).toBe('Date,Group,Paid by,Paid to,Amount,Currency,Method,Status,Notes');
    expect(before[1]).toBe('2026-11-10,Goa Trip 2026,Rahul,Alex,30.00,INR,UPI,Completed,');

    await team.rahul.agent.post(`/api/settlements/${team.settlementId}/void`);
    const after = lines((await team.alex.agent.get('/api/exports/settlements')).text);
    expect(after[1]).toContain(',UPI,Cancelled,');
  });

  it('refuse bad filters', async () => {
    const team = await makeTeam();
    for (const query of ['from=2026-13-01', 'to=yesterday', 'from=2026-12-31&to=2026-01-01']) {
      expect((await team.alex.agent.get(`/api/exports/expenses?${query}`)).status, query).toBe(400);
    }
  });
});