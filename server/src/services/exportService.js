import { prisma } from '../config/db.js';
import { AppError } from '../utils/AppError.js';
import { buildExpensesCsv, buildSettlementsCsv } from '../utils/exportRows.js';

export const EXPORT_MAX_ROWS = 10000;

const toDate = (value) => new Date(`${value}T00:00:00.000Z`);
const toIsoDate = (date) => date.toISOString().slice(0, 10);

async function findScope(actor, groupId) {
  const memberships = await prisma.groupMember.findMany({
    where: { userId: actor.id },
    select: { group: { select: { id: true, name: true, currency: true } } },
  });
  const groups = new Map(memberships.map((membership) => [membership.group.id, membership.group]));
  if (groupId && !groups.has(groupId)) throw new AppError(404, 'Group not found');
  return { groups, ids: groupId ? [groupId] : [...groups.keys()] };
}

function dateFilter({ from, to }) {
  if (!from && !to) return {};
  return { date: { ...(from && { gte: toDate(from) }), ...(to && { lte: toDate(to) }) } };
}

async function findNames(userIds) {
  const unique = [...new Set(userIds.filter(Boolean))];
  if (unique.length === 0) return new Map();
  const people = await prisma.user.findMany({ where: { id: { in: unique } }, select: { id: true, name: true } });
  return new Map(people.map((person) => [person.id, person.name]));
}

function checkSize(rows) {
  if (rows.length > EXPORT_MAX_ROWS) {
    throw new AppError(400, 'That is too many rows to export at once. Choose one group or a shorter date range.');
  }
}

function filenameFor(kind) {
  return `splitmate-${kind}-${new Date().toISOString().slice(0, 10)}.csv`;
}

export async function exportExpenses(actor, query) {
  const { groups, ids } = await findScope(actor, query.groupId);

  const rows =
    ids.length === 0
      ? []
      : await prisma.expense.findMany({
          where: { groupId: { in: ids }, ...dateFilter(query) },
          orderBy: [{ date: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }],
          take: EXPORT_MAX_ROWS + 1,
          select: {
            groupId: true,
            description: true,
            amount: true,
            date: true,
            category: true,
            splitType: true,
            notes: true,
            paidById: true,
            createdById: true,
            splits: { select: { userId: true, amount: true } },
          },
        });
  checkSize(rows);

  const names = await findNames(rows.flatMap((row) => [row.paidById, row.createdById, ...row.splits.map((split) => split.userId)]));
  const nameOf = (userId) => names.get(userId) ?? 'Former member';

  const csv = buildExpensesCsv(
    rows.map((row) => ({
      date: toIsoDate(row.date),
      groupName: groups.get(row.groupId)?.name ?? '',
      currency: groups.get(row.groupId)?.currency ?? '',
      description: row.description,
      category: row.category,
      paidByName: nameOf(row.paidById),
      amount: row.amount,
      splitType: row.splitType,
      splits: row.splits.map((split) => ({ name: nameOf(split.userId), amount: split.amount })),
      notes: row.notes,
      createdByName: nameOf(row.createdById),
    }))
  );
  return { csv, filename: filenameFor('expenses') };
}

export async function exportSettlements(actor, query) {
  const { groups, ids } = await findScope(actor, query.groupId);

  const rows =
    ids.length === 0
      ? []
      : await prisma.settlement.findMany({
          where: { groupId: { in: ids }, ...dateFilter(query) },
          orderBy: [{ date: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }],
          take: EXPORT_MAX_ROWS + 1,
          select: {
            groupId: true,
            paidById: true,
            paidToId: true,
            amount: true,
            paymentMethod: true,
            status: true,
            date: true,
            notes: true,
          },
        });
  checkSize(rows);

  const names = await findNames(rows.flatMap((row) => [row.paidById, row.paidToId]));
  const nameOf = (userId) => names.get(userId) ?? 'Former member';

  const csv = buildSettlementsCsv(
    rows.map((row) => ({
      date: toIsoDate(row.date),
      groupName: groups.get(row.groupId)?.name ?? '',
      currency: groups.get(row.groupId)?.currency ?? '',
      paidByName: nameOf(row.paidById),
      paidToName: nameOf(row.paidToId),
      amount: row.amount,
      paymentMethod: row.paymentMethod,
      status: row.status,
      notes: row.notes,
    }))
  );
  return { csv, filename: filenameFor('payments') };
}