import { countPlan } from './demoPlan.js';

function asMember(member) {
  return typeof member === 'string' ? { user: member } : member;
}

export async function runDemoSeed({ prisma, hash, connect, plan, log = () => {} }) {
  const existing = await prisma.user.findFirst({
    where: { email: { in: plan.users.map((user) => user.email) } },
    select: { id: true },
  });
  if (existing) return { skipped: true };

  const passwordHash = await hash(plan.password);
  const users = new Map();
  for (const spec of plan.users) {
    const created = await prisma.user.create({
      data: { name: spec.name, email: spec.email, passwordHash, emailVerifiedAt: new Date() },
      select: { id: true },
    });
    users.set(spec.key, { ...spec, id: created.id });
  }
  log(`Created ${users.size} people`);

  const clients = new Map();
  for (const [key, user] of users) clients.set(key, await connect(user.email, plan.password));

  async function call(actor, path, body, what) {
    const response = await clients.get(actor).post(path, body);
    if (response.status < 200 || response.status >= 300) {
      throw new Error(`${what} failed (${response.status}): ${response.body?.message ?? 'no message'}`);
    }
    return response.body;
  }

  const idOf = (key) => users.get(key).id;
  const participantsOf = (list) =>
    list.map((person) => ({ userId: idOf(person.user), ...(person.value !== undefined && { value: person.value }) }));

  for (const group of plan.groups) {
    const created = await call(group.owner, '/api/groups', { name: group.name, currency: group.currency }, `Creating “${group.name}”`);
    const groupId = created.group.id;

    for (const raw of group.members) {
      const member = asMember(raw);
      await prisma.groupMember.create({ data: { groupId, userId: idOf(member.user), role: member.role ?? 'MEMBER' } });
    }

    const expenseIds = new Map();
    for (const expense of group.expenses) {
      const body = await call(
        expense.paidBy,
        '/api/expenses',
        {
          groupId,
          description: expense.description,
          amount: expense.amount,
          paidById: idOf(expense.paidBy),
          date: expense.date,
          category: expense.category,
          ...(expense.notes && { notes: expense.notes }),
          splitType: expense.splitType,
          participants: participantsOf(expense.participants),
        },
        `Adding “${expense.description}”`
      );
      expenseIds.set(expense.key, body.expense.id);
    }

    for (const item of group.recurring) {
      const body = await call(
        item.by,
        '/api/recurring',
        {
          groupId,
          description: item.description,
          amount: item.amount,
          paidById: idOf(item.paidBy),
          category: item.category,
          splitType: item.splitType,
          participants: participantsOf(item.participants),
          frequency: item.frequency,
          startDate: item.startDate,
          endDate: null,
        },
        `Setting up “${item.description}”`
      );
      if (item.paused) await call(item.by, `/api/recurring/${body.recurring.id}/pause`, undefined, `Pausing “${item.description}”`);
    }

    for (const payment of group.settlements) {
      const body = await call(
        payment.from,
        '/api/settlements',
        {
          groupId,
          paidById: idOf(payment.from),
          paidToId: idOf(payment.to),
          amount: payment.amount,
          paymentMethod: payment.method,
          date: payment.date,
        },
        'Recording a payment'
      );
      if (payment.voided) await call(payment.from, `/api/settlements/${body.settlement.id}/void`, undefined, 'Cancelling a payment');
    }

    for (const comment of group.comments) {
      await call(comment.by, `/api/expenses/${expenseIds.get(comment.on)}/comments`, { content: comment.text }, 'Adding a comment');
    }

    log(`Filled “${group.name}”`);
  }

  return { skipped: false, ...countPlan(plan) };
}