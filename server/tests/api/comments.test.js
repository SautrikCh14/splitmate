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
  const aman = await createUser(app, 'Aman');
  const eve = await createUser(app, 'Eve');
  const group = (await alex.agent.post('/api/groups').send({ name: 'Goa Trip 2026', currency: 'INR' })).body.group;
  await addMember(group.id, rahul.user.id);
  await addMember(group.id, aman.user.id);
  await prisma.groupMember.update({
    where: { userId_groupId: { userId: aman.user.id, groupId: group.id } },
    data: { role: 'ADMIN' },
  });

  const created = await alex.agent.post('/api/expenses').send({
    groupId: group.id,
    description: 'Beach shack dinner',
    amount: 10000,
    paidById: alex.user.id,
    date: '2026-11-06',
    splitType: 'EQUAL',
    participants: [{ userId: alex.user.id }, { userId: rahul.user.id }],
  });
  expect(created.status).toBe(201);
  return { alex, rahul, aman, eve, group, expenseId: created.body.expense.id };
}

const post = (person, team, content) => person.agent.post(`/api/expenses/${team.expenseId}/comments`).send({ content });

describe('comments', () => {
  it('need a login', async () => {
    const team = await makeTeam();
    expect((await request(app).get(`/api/expenses/${team.expenseId}/comments`)).status).toBe(401);
    expect((await request(app).post(`/api/expenses/${team.expenseId}/comments`).send({ content: 'Hi' })).status).toBe(401);
    expect((await request(app).put('/api/comments/anything').send({ content: 'Hi' })).status).toBe(401);
    expect((await request(app).delete('/api/comments/anything')).status).toBe(401);
  });

  it('can be written and read by any member, oldest first, with the author taken from the login', async () => {
    const team = await makeTeam();
    const first = await post(team.alex, team, '  Great dinner!  ');
    expect(first.status).toBe(201);
    expect(first.body.comment).toMatchObject({
      content: 'Great dinner!',
      author: { id: team.alex.user.id, name: 'Alex' },
      canEdit: true,
      canDelete: true,
      edited: false,
    });
    await post(team.rahul, team, 'Agreed');

    const list = await team.rahul.agent.get(`/api/expenses/${team.expenseId}/comments`);
    expect(list.status).toBe(200);
    expect(list.body.comments.map((c) => [c.author.name, c.content, c.canEdit, c.canDelete])).toEqual([
      ['Alex', 'Great dinner!', false, false],
      ['Rahul', 'Agreed', true, true],
    ]);
  });

  it('refuse empty or over-long text, and any attempt to choose the author', async () => {
    const team = await makeTeam();
    expect((await post(team.alex, team, '   ')).status).toBe(400);
    expect((await post(team.alex, team, 'x'.repeat(1001))).status).toBe(400);
    const sneaky = await team.alex.agent.post(`/api/expenses/${team.expenseId}/comments`).send({ content: 'Hi', userId: team.rahul.user.id });
    expect(sneaky.status).toBe(400);
    expect(await prisma.expenseComment.count()).toBe(0);
  });

  it('are hidden from outsiders, exactly like a missing expense', async () => {
    const team = await makeTeam();
    const comment = (await post(team.alex, team, 'Private')).body.comment;
    expect((await team.eve.agent.get(`/api/expenses/${team.expenseId}/comments`)).status).toBe(404);
    expect((await post(team.eve, team, 'Hello')).status).toBe(404);
    expect((await team.eve.agent.put(`/api/comments/${comment.id}`).send({ content: 'x' })).status).toBe(404);
    expect((await team.eve.agent.delete(`/api/comments/${comment.id}`)).status).toBe(404);
    expect((await team.alex.agent.get('/api/expenses/nope/comments')).status).toBe(404);
    expect(await prisma.expenseComment.count()).toBe(1);
  });

  it('can be edited only by their author, and are then marked edited', async () => {
    const team = await makeTeam();
    const comment = (await post(team.rahul, team, 'Original')).body.comment;
    await prisma.expenseComment.update({ where: { id: comment.id }, data: { createdAt: new Date(Date.now() - 60_000) } });

    expect((await team.alex.agent.put(`/api/comments/${comment.id}`).send({ content: 'Hijacked' })).status).toBe(403);
    expect((await team.aman.agent.put(`/api/comments/${comment.id}`).send({ content: 'Hijacked' })).status).toBe(403);

    const edited = await team.rahul.agent.put(`/api/comments/${comment.id}`).send({ content: 'Corrected' });
    expect(edited.status).toBe(200);
    expect(edited.body.comment).toMatchObject({ content: 'Corrected', edited: true });
  });

  it('can be deleted by their author, or by an owner or admin, but not by another member', async () => {
    const team = await makeTeam();
    const own = (await post(team.rahul, team, 'Mine')).body.comment;
    const byOwner = (await post(team.rahul, team, 'Owner removes this')).body.comment;
    const byAdmin = (await post(team.rahul, team, 'Admin removes this')).body.comment;
    const alexes = (await post(team.alex, team, 'Alex wrote this')).body.comment;

    expect((await team.rahul.agent.delete(`/api/comments/${alexes.id}`)).status).toBe(403);
    expect((await team.rahul.agent.delete(`/api/comments/${own.id}`)).status).toBe(204);
    expect((await team.alex.agent.delete(`/api/comments/${byOwner.id}`)).status).toBe(204);
    expect((await team.aman.agent.delete(`/api/comments/${byAdmin.id}`)).status).toBe(204);

    const remaining = await team.alex.agent.get(`/api/expenses/${team.expenseId}/comments`);
    expect(remaining.body.comments.map((c) => c.content)).toEqual(['Alex wrote this']);
  });

  it('disappear with their expense', async () => {
    const team = await makeTeam();
    await post(team.rahul, team, 'Soon gone');
    expect((await team.alex.agent.delete(`/api/expenses/${team.expenseId}`)).status).toBe(200);
    expect(await prisma.expenseComment.count()).toBe(0);
  });
});