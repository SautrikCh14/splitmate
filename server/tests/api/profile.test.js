import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import bcrypt from 'bcrypt';
import request from 'supertest';
import app from '../../src/app.js';
import { prisma } from '../../src/config/db.js';
import { resetDatabase, createUser, addMember } from '../helpers.js';

beforeEach(resetDatabase);
afterAll(async () => {
  await resetDatabase();
  await prisma.$disconnect();
});

const PASSWORD = 'OldPassw0rd1';

async function withKnownPassword(person) {
  await prisma.user.update({ where: { id: person.user.id }, data: { passwordHash: await bcrypt.hash(PASSWORD, 4) } });
  return person;
}

const login = (person, password) => request(app).post('/api/auth/login').send({ email: person.user.email, password });

describe('the profile endpoints', () => {
  it('need a login', async () => {
    expect((await request(app).put('/api/profile').send({ name: 'A', preferredCurrency: 'INR' })).status).toBe(401);
    expect((await request(app).put('/api/profile/password').send({ currentPassword: 'a', newPassword: 'b1234567' })).status).toBe(401);
    expect((await request(app).delete('/api/profile').send({ password: 'a' })).status).toBe(401);
  });

  it('update the name and currency, and the change shows everywhere', async () => {
    const alex = await createUser(app, 'Alex');
    const res = await alex.agent.put('/api/profile').send({ name: '  Alex S  ', preferredCurrency: 'USD' });

    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ id: alex.user.id, name: 'Alex S', preferredCurrency: 'USD', email: alex.user.email });
    expect(res.body.user).not.toHaveProperty('passwordHash');

    const me = await alex.agent.get('/api/auth/me');
    expect(me.body.user).toMatchObject({ name: 'Alex S', preferredCurrency: 'USD' });
  });

  it('refuse bad changes, including an attempt to change the email', async () => {
    const alex = await createUser(app, 'Alex');
    for (const body of [
      { name: '', preferredCurrency: 'INR' },
      { name: 'Alex', preferredCurrency: 'XYZ' },
      { name: 'Alex', preferredCurrency: 'INR', email: 'other@example.com' },
      { preferredCurrency: 'INR' },
    ]) {
      expect((await alex.agent.put('/api/profile').send(body)).status, JSON.stringify(body)).toBe(400);
    }
    expect((await alex.agent.get('/api/auth/me')).body.user.email).toBe(alex.user.email);
  });

  it('change the password only when the current one is right, and never log the person out for a wrong one', async () => {
    const alex = await withKnownPassword(await createUser(app, 'Alex'));

    const wrong = await alex.agent.put('/api/profile/password').send({ currentPassword: 'WrongPassw0rd', newPassword: 'NewPassw0rd1' });
    expect(wrong.status).toBe(400);
    expect(wrong.body.errors.currentPassword).toBeTruthy();
    expect((await alex.agent.get('/api/auth/me')).status).toBe(200);

    for (const newPassword of ['short1', 'nonumbershere', '123456789', PASSWORD]) {
      expect((await alex.agent.put('/api/profile/password').send({ currentPassword: PASSWORD, newPassword })).status, newPassword).toBe(400);
    }

    const ok = await alex.agent.put('/api/profile/password').send({ currentPassword: PASSWORD, newPassword: 'NewPassw0rd1' });
    expect(ok.status).toBe(200);
    expect((await login(alex, 'NewPassw0rd1')).status).toBe(200);
    expect((await login(alex, PASSWORD)).status).toBe(401);
  });

  it('refuse to delete the account with a wrong password, or while owning a group', async () => {
    const alex = await withKnownPassword(await createUser(app, 'Alex'));
    await alex.agent.post('/api/groups').send({ name: 'Goa Trip 2026', currency: 'INR' });

    const wrong = await alex.agent.delete('/api/profile').send({ password: 'WrongPassw0rd' });
    expect(wrong.status).toBe(400);
    expect(wrong.body.errors.password).toBeTruthy();

    const owner = await alex.agent.delete('/api/profile').send({ password: PASSWORD });
    expect(owner.status).toBe(409);
    expect(owner.body.message).toContain('Goa Trip 2026');
    expect((await prisma.user.findUnique({ where: { id: alex.user.id } })).deletedAt).toBeNull();
  });

  it('refuse to delete the account while a balance is unsettled', async () => {
    const alex = await createUser(app, 'Alex');
    const rahul = await withKnownPassword(await createUser(app, 'Rahul'));
    const group = (await alex.agent.post('/api/groups').send({ name: 'Goa Trip 2026', currency: 'INR' })).body.group;
    await addMember(group.id, rahul.user.id);
    await alex.agent.post('/api/expenses').send({
      groupId: group.id,
      description: 'Dinner',
      amount: 10000,
      paidById: alex.user.id,
      date: '2026-11-06',
      splitType: 'EQUAL',
      participants: [{ userId: alex.user.id }, { userId: rahul.user.id }],
    });

    const res = await rahul.agent.delete('/api/profile').send({ password: PASSWORD });
    expect(res.status).toBe(409);
    expect(res.body.message).toContain('Goa Trip 2026');
  });

  it('anonymize the account once everything is settled, and leave the group’s books intact', async () => {
    const alex = await createUser(app, 'Alex');
    const rahul = await withKnownPassword(await createUser(app, 'Rahul'));
    const group = (await alex.agent.post('/api/groups').send({ name: 'Goa Trip 2026', currency: 'INR' })).body.group;
    await addMember(group.id, rahul.user.id);
    await alex.agent.post('/api/expenses').send({
      groupId: group.id,
      description: 'Dinner',
      amount: 10000,
      paidById: alex.user.id,
      date: '2026-11-06',
      splitType: 'EQUAL',
      participants: [{ userId: alex.user.id }, { userId: rahul.user.id }],
    });
    await rahul.agent.post('/api/settlements').send({
      groupId: group.id,
      paidById: rahul.user.id,
      paidToId: alex.user.id,
      amount: 5000,
      paymentMethod: 'UPI',
      date: '2026-11-10',
    });

    const res = await rahul.agent.delete('/api/profile').send({ password: PASSWORD });
    expect(res.status).toBe(200);

    const stored = await prisma.user.findUnique({ where: { id: rahul.user.id } });
    expect(stored.deletedAt).not.toBeNull();
    expect(stored.name).toBe('Deleted user');
    expect(stored.email).not.toBe(rahul.user.email);
    expect(await prisma.groupMember.count({ where: { userId: rahul.user.id } })).toBe(0);
    expect(await prisma.expense.count({ where: { groupId: group.id } })).toBe(1);
    expect(await prisma.settlement.count({ where: { groupId: group.id } })).toBe(1);

    expect((await login(rahul, PASSWORD)).status).toBe(401);
    expect((await rahul.agent.get('/api/auth/me')).status).toBe(401);

    const balances = await alex.agent.get(`/api/groups/${group.id}/balances`);
    expect(balances.status).toBe(200);
    expect(balances.body.balances.members.map((m) => m.name)).toEqual(['Alex']);
  });
});