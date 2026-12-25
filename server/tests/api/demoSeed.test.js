import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import bcrypt from 'bcrypt';
import request from 'supertest';
import app from '../../src/app.js';
import { prisma } from '../../src/config/db.js';
import { buildDemoPlan, countPlan, DEMO_PASSWORD } from '../../src/demo/demoPlan.js';
import { runDemoSeed } from '../../src/demo/runDemoSeed.js';
import { resetDatabase } from '../helpers.js';

beforeEach(resetDatabase);
afterAll(async () => {
  await resetDatabase();
  await prisma.$disconnect();
});

async function connect(email, password) {
  const agent = request.agent(app);
  const login = await agent.post('/api/auth/login').send({ email, password });
  if (login.status !== 200) throw new Error(`Could not log in as ${email} (${login.status})`);
  return {
    post: async (path, body) => {
      const sent = agent.post(path);
      const result = await (body === undefined ? sent : sent.send(body));
      return { status: result.status, body: result.body };
    },
  };
}

async function seed() {
  const plan = buildDemoPlan(new Date().toISOString().slice(0, 10));
  const summary = await runDemoSeed({ prisma, hash: (password) => bcrypt.hash(password, 4), connect, plan });
  return { plan, summary };
}

describe('the demo data', () => {
  it('creates everything the plan describes', async () => {
    const { plan, summary } = await seed();
    const counts = countPlan(plan);

    expect(summary).toEqual({ skipped: false, ...counts });
    expect(await prisma.user.count()).toBe(counts.users);
    expect(await prisma.group.count()).toBe(counts.groups);
    expect(await prisma.expense.count()).toBe(counts.expenses + counts.recurring);
    expect(await prisma.recurringExpense.count()).toBe(counts.recurring);
    expect(await prisma.recurringExpense.count({ where: { isActive: false } })).toBe(1);
    expect(await prisma.settlement.count()).toBe(counts.settlements);
    expect(await prisma.settlement.count({ where: { status: 'VOIDED' } })).toBe(1);
    expect(await prisma.expenseComment.count()).toBe(counts.comments);
  });

  it('lets every demo person log in with the demo password', async () => {
    const { plan } = await seed();
    for (const user of plan.users) {
      const res = await request(app).post('/api/auth/login').send({ email: user.email, password: DEMO_PASSWORD });
      expect(res.status, user.email).toBe(200);
    }
  });

  it('gives every main screen something to show', async () => {
    const { plan } = await seed();
    const agent = request.agent(app);
    await agent.post('/api/auth/login').send({ email: plan.users[0].email, password: DEMO_PASSWORD });

    const groups = await agent.get('/api/groups');
    expect(groups.status).toBe(200);
    expect(groups.body.groups).toHaveLength(3);

    for (const path of ['/api/balances', '/api/analytics', '/api/activity', '/api/settlements', '/api/exports/expenses']) {
      expect((await agent.get(path)).status, path).toBe(200);
    }
    const expenses = await agent.get('/api/expenses');
    expect(expenses.status).toBe(200);
    expect(expenses.body.expenses.length).toBeGreaterThan(0);

    const recurring = await agent.get('/api/recurring');
    expect(recurring.body.recurring).toHaveLength(3);
  });

  it('changes nothing when it is run again', async () => {
    await seed();
    const before = [await prisma.user.count(), await prisma.expense.count(), await prisma.settlement.count()];
    const again = await seed();

    expect(again.summary).toEqual({ skipped: true });
    expect([await prisma.user.count(), await prisma.expense.count(), await prisma.settlement.count()]).toEqual(before);
  });
});