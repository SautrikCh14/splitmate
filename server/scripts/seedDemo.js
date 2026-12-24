import bcrypt from 'bcrypt';
import request from 'supertest';
import app from '../src/app.js';
import { prisma } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { buildDemoPlan } from '../src/demo/demoPlan.js';
import { runDemoSeed } from '../src/demo/runDemoSeed.js';

if (env.NODE_ENV === 'production' && process.env.ALLOW_DEMO_SEED !== 'yes') {
  console.error('Refusing to add demo data to a production database. Set ALLOW_DEMO_SEED=yes if you really mean it.');
  process.exit(1);
}

async function connect(email, password) {
  const agent = request.agent(app);
  const response = await agent.post('/api/auth/login').send({ email, password, remember: false });
  if (response.status !== 200) throw new Error(`Could not log in as ${email} (${response.status})`);
  return {
    post: async (path, body) => {
      const sent = agent.post(path);
      const result = await (body === undefined ? sent : sent.send(body));
      return { status: result.status, body: result.body };
    },
  };
}

const today = new Date().toISOString().slice(0, 10);

try {
  const plan = buildDemoPlan(today);
  const summary = await runDemoSeed({ prisma, hash: (password) => bcrypt.hash(password, 10), connect, plan, log: console.log });

  if (summary.skipped) {
    console.log('Demo data is already there, so nothing was changed.');
  } else {
    console.log(`Done: ${summary.users} people, ${summary.groups} groups, ${summary.expenses} expenses, ${summary.recurring} recurring, ${summary.settlements} payments, ${summary.comments} comments.`);
    console.log('Log in with any of these emails and the password below:');
    for (const user of plan.users) console.log(`  ${user.email}`);
    console.log(`  Password: ${plan.password}`);
  }
} catch (error) {
  console.error(`The demo data could not be created: ${error.message}`);
  console.error('If it stopped part-way, reset your development database with: npx prisma migrate reset');
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}