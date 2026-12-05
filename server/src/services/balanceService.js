import { prisma } from '../config/db.js';
import { AppError } from '../utils/AppError.js';
import {
  groupIsSettled,
  shapeGroupBalances,
  shapeSimplifiedSettlements,
  shapeUserSummary,
  userHasBalance,
} from '../utils/balanceReport.js';

// Loads everything needed to work out balances for some groups, in three queries however many
// groups there are. Members come in join order, which settles every tie the same way each time.
async function loadLedgers(groupIds) {
  const [groups, expenses, settlements] = await Promise.all([
    prisma.group.findMany({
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
    prisma.expense.findMany({
      where: { groupId: { in: groupIds } },
      select: { groupId: true, paidById: true, amount: true, splits: { select: { userId: true, amount: true } } },
    }),
    prisma.settlement.findMany({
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

async function loadLedger(groupId) {
  const ledger = (await loadLedgers([groupId])).get(groupId);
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