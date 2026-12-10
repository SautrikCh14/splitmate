import { prisma } from '../config/db.js';
import { AppError } from '../utils/AppError.js';
import {
  groupIsSettled,
  shapeGroupBalances,
  shapeSimplifiedSettlements,
  shapeUserSummary,
  userHasBalance,
} from '../utils/balanceReport.js';

async function loadLedgers(groupIds, client = prisma) {
  const [groups, expenses, settlements] = await Promise.all([
    client.group.findMany({
      where: { id: { in: groupIds } },
      select: {
        id: true,
        name: true,
        currency: true,
        members: {
          orderBy: [{ joinedAt: 'asc' }, { id: 'asc' }],
          select: { userId: true, user: { select: { name: true } } },
        },
      },
    }),
    client.expense.findMany({
      where: { groupId: { in: groupIds } },
      select: { groupId: true, paidById: true, amount: true, splits: { select: { userId: true, amount: true } } },
    }),
    client.settlement.findMany({
      where: { groupId: { in: groupIds } },
      select: { groupId: true, paidById: true, paidToId: true, amount: true, status: true },
    }),
  ]);

  const ledgers = new Map(
    groups.map((group) => [
      group.id,
      {
        id: group.id,
        name: group.name,
        currency: group.currency,
        members: group.members.map((member) => ({ userId: member.userId, name: member.user.name })),
        expenses: [],
        settlements: [],
      },
    ])
  );
  for (const expense of expenses) ledgers.get(expense.groupId)?.expenses.push(expense);
  for (const settlement of settlements) ledgers.get(settlement.groupId)?.settlements.push(settlement);
  return ledgers;
}


export async function loadLedger(groupId, client = prisma) {
  const ledger = (await loadLedgers([groupId], client)).get(groupId);
  if (!ledger) throw new AppError(404, 'Group not found');
  return ledger;
}

export async function getGroupBalances(actor, groupId) {
  return shapeGroupBalances(await loadLedger(groupId), actor.id);
}

export async function getSimplifiedSettlements(groupId) {
  return shapeSimplifiedSettlements(await loadLedger(groupId));
}

export async function getUserSummary(actor) {
  const memberships = await prisma.groupMember.findMany({ where: { userId: actor.id }, select: { groupId: true } });
  const ledgers = await loadLedgers(memberships.map((membership) => membership.groupId));
  return shapeUserSummary([...ledgers.values()], actor.id);
}

export async function userHasOutstandingBalance(groupId, userId) {
  return userHasBalance(await loadLedger(groupId), userId);
}

export async function groupHasNoBalances(groupId) {
  return groupIsSettled(await loadLedger(groupId));
}