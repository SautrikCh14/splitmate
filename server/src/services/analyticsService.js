import { prisma } from '../config/db.js';
import { AppError } from '../utils/AppError.js';
import { buildAnalytics } from '../utils/analyticsMath.js';

const toDate = (value) => new Date(`${value}T00:00:00.000Z`);
const toIsoDate = (date) => date.toISOString().slice(0, 10);

export async function getAnalytics(actor, query) {
  const memberships = await prisma.groupMember.findMany({
    where: { userId: actor.id },
    select: { group: { select: { id: true, name: true, currency: true } } },
  });
  const groups = memberships.map((membership) => membership.group);
  const currencies = [...new Set(groups.map((group) => group.currency))].sort();

  let scope;
  let currency;
  if (query.groupId) {
    const group = groups.find((item) => item.id === query.groupId);
    if (!group) throw new AppError(404, 'Group not found'); // same answer for outsiders and missing groups
    scope = [group];
    currency = group.currency;
  } else {
    currency = query.currency ?? (currencies.includes(actor.preferredCurrency) ? actor.preferredCurrency : currencies[0]);
    scope = groups.filter((group) => group.currency === currency);
  }

  const envelope = {
    currency: currency ?? actor.preferredCurrency ?? 'INR',
    currencies,
    groupId: query.groupId ?? null,
    groups: groups.filter((group) => group.currency === currency).map(({ id, name }) => ({ id, name })),
    range: { from: query.from ?? null, to: query.to ?? null },
  };

  const groupIds = scope.map((group) => group.id);
  const [expenses, members] = groupIds.length === 0
    ? [[], []]
    : await Promise.all([
        prisma.expense.findMany({
          where: {
            groupId: { in: groupIds },
            ...((query.from || query.to) && {
              date: { ...(query.from && { gte: toDate(query.from) }), ...(query.to && { lte: toDate(query.to) }) },
            }),
          },
          select: { amount: true, date: true, category: true, paidById: true, splits: { select: { userId: true, amount: true } } },
        }),
        prisma.groupMember.findMany({
          where: { groupId: { in: groupIds } },
          select: { userId: true, user: { select: { name: true } } },
        }),
      ]);

  const names = new Map(members.map((member) => [member.userId, member.user.name]));
  const result = buildAnalytics({
    expenses: expenses.map((expense) => ({ ...expense, date: toIsoDate(expense.date) })),
    userId: actor.id,
    nameOf: (userId) => names.get(userId) ?? 'Former member',
    from: query.from,
    to: query.to,
  });

  return { ...envelope, ...result };
}