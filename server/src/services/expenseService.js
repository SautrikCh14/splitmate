import { prisma } from '../config/db.js';
import { AppError } from '../utils/AppError.js';
import { can } from '../utils/permissions.js';
import { computeSplits, SplitError } from '../utils/splitMath.js';

const toDate = (value) => new Date(`${value}T00:00:00.000Z`);
const toIsoDate = (date) => date.toISOString().slice(0, 10);

const userSummary = { select: { id: true, name: true } };

const detailInclude = {
  group: { select: { name: true, currency: true } },
  paidBy: userSummary,
  createdBy: userSummary,
  splits: { orderBy: { id: 'asc' }, include: { user: userSummary } },
};

function fieldError(field, message) {
  return new AppError(400, message, { [field]: message });
}

// Only the person who added an expense, or an owner or admin, may change or delete it.
function canModify(membership, expense, userId) {
  return expense.createdById === userId || can(membership.role, 'expense:edit-any');
}

function toDetail(expense, userId, membership) {
  const splits = expense.splits.map((split) => ({
    userId: split.userId,
    name: split.user.name,
    amount: split.amount,
    percentage: split.percentage,
    shares: split.shares,
  }));

  return {
    id: expense.id,
    description: expense.description,
    amount: expense.amount, // integer paise
    currency: expense.group.currency,
    category: expense.category,
    splitType: expense.splitType,
    date: toIsoDate(expense.date),
    notes: expense.notes,
    groupId: expense.groupId,
    groupName: expense.group.name,
    paidBy: expense.paidBy,
    createdBy: expense.createdBy,
    createdAt: expense.createdAt,
    updatedAt: expense.updatedAt,
    splits,
    yourShare: splits.find((split) => split.userId === userId)?.amount ?? 0,
    canEdit: canModify(membership, expense, userId),
  };
}

// Everything the server must check before it saves or previews an expense:
// the caller belongs to the group, the payer and everyone in the split are members, and the
// split adds up. The people are put into the group's join order here, whatever order the
// client sent, so the rule for leftover paise never depends on the client.
async function prepare(actor, groupId, input) {
  const members = await prisma.groupMember.findMany({
    where: { groupId },
    orderBy: [{ joinedAt: 'asc' }, { id: 'asc' }],
    include: { user: userSummary },
  });

  const membership = members.find((member) => member.userId === actor.id);
  if (!membership) throw new AppError(404, 'Group not found');

  const joinOrder = new Map(members.map((member, index) => [member.userId, index]));

  if (!joinOrder.has(input.paidById)) {
    throw fieldError('paidById', 'The person who paid must be a member of the group');
  }
  if (input.participants.some((person) => !joinOrder.has(person.userId))) {
    throw fieldError('participants', 'Everyone in the split must be a member of the group');
  }

  const ordered = [...input.participants].sort((a, b) => joinOrder.get(a.userId) - joinOrder.get(b.userId));

  let splits;
  try {
    splits = computeSplits({ total: input.amount, splitType: input.splitType, participants: ordered });
  } catch (error) {
    if (error instanceof SplitError) throw new AppError(400, error.message, error.fields);
    throw error;
  }

  return { members, membership, splits };
}

const splitRows = (splits) =>
  splits.map(({ userId, amount, percentage, shares }) => ({ userId, amount, percentage, shares }));

async function loadExpenseFor(actor, expenseId) {
  const expense = await prisma.expense.findUnique({ where: { id: expenseId }, include: detailInclude });
  if (!expense) throw new AppError(404, 'Expense not found');

  const membership = await prisma.groupMember.findUnique({
    where: { userId_groupId: { userId: actor.id, groupId: expense.groupId } },
  });
  // Someone outside the group gets the same answer as for an expense that does not exist.
  if (!membership) throw new AppError(404, 'Expense not found');

  return { expense, membership };
}

export async function previewExpense(actor, input) {
  const { members, splits } = await prepare(actor, input.groupId, input);
  const names = new Map(members.map((member) => [member.userId, member.user.name]));

  return {
    amount: input.amount,
    splitType: input.splitType,
    splits: splits.map((split) => ({ ...split, name: names.get(split.userId) })),
  };
}

export async function createExpense(actor, input) {
  const { membership, splits } = await prepare(actor, input.groupId, input);

  const expense = await prisma.$transaction(async (tx) => {
    const created = await tx.expense.create({
      data: {
        description: input.description,
        amount: input.amount,
        paidById: input.paidById,
        createdById: actor.id,
        groupId: input.groupId,
        category: input.category,
        splitType: input.splitType,
        date: toDate(input.date),
        notes: input.notes ?? null,
        splits: { create: splitRows(splits) },
      },
      include: detailInclude,
    });

    await tx.activity.create({
      data: {
        groupId: input.groupId,
        userId: actor.id,
        action: 'EXPENSE_ADDED',
        description: `${actor.name} added “${input.description}”`,
        metadata: { expenseId: created.id, description: input.description, amount: input.amount },
      },
    });
    return created;
  });

  return toDetail(expense, actor.id, membership);
}

export async function getExpense(actor, expenseId) {
  const { expense, membership } = await loadExpenseFor(actor, expenseId);
  return toDetail(expense, actor.id, membership);
}

export async function updateExpense(actor, expenseId, input) {
  const { expense: existing, membership } = await loadExpenseFor(actor, expenseId);
  if (!canModify(membership, existing, actor.id)) {
    throw new AppError(403, 'Only the person who added this expense, or a group admin, can change it');
  }

  const { splits } = await prepare(actor, existing.groupId, input);

  const expense = await prisma.$transaction(async (tx) => {
    // The old split rows go and the new ones are written, so the saved splits always match
    // the saved amount, never a mix of old and new.
    await tx.expenseSplit.deleteMany({ where: { expenseId } });

    const updated = await tx.expense.update({
      where: { id: expenseId },
      data: {
        description: input.description,
        amount: input.amount,
        paidById: input.paidById,
        category: input.category,
        splitType: input.splitType,
        date: toDate(input.date),
        notes: input.notes ?? null,
        splits: { create: splitRows(splits) },
      },
      include: detailInclude,
    });

    await tx.activity.create({
      data: {
        groupId: existing.groupId,
        userId: actor.id,
        action: 'EXPENSE_EDITED',
        description: `${actor.name} edited “${input.description}”`,
        metadata: {
          expenseId,
          description: input.description,
          amount: input.amount,
          previous: { description: existing.description, amount: existing.amount },
        },
      },
    });
    return updated;
  });

  return toDetail(expense, actor.id, membership);
}

export async function deleteExpense(actor, expenseId) {
  const { expense, membership } = await loadExpenseFor(actor, expenseId);
  if (!canModify(membership, expense, actor.id)) {
    throw new AppError(403, 'Only the person who added this expense, or a group admin, can delete it');
  }

  await prisma.$transaction(async (tx) => {
    await tx.expense.delete({ where: { id: expenseId } }); // its splits and comments go with it
    await tx.activity.create({
      data: {
        groupId: expense.groupId,
        userId: actor.id,
        action: 'EXPENSE_DELETED',
        description: `${actor.name} deleted “${expense.description}”`,
        // A snapshot, because the expense itself no longer exists.
        metadata: {
          expenseId,
          description: expense.description,
          amount: expense.amount,
          paidById: expense.paidById,
          date: toIsoDate(expense.date),
        },
      },
    });
  });
}

export async function listExpenses(actor, query) {
  const { page, pageSize, search, groupId, category, paidById, from, to, sortBy, order } = query;

  const where = {
    // Only expenses from groups the caller belongs to, whatever filters are given.
    group: { members: { some: { userId: actor.id } } },
    ...(groupId && { groupId }),
    ...(category && { category }),
    ...(paidById && { paidById }),
    ...(search && { description: { contains: search, mode: 'insensitive' } }),
    ...((from || to) && {
      date: { ...(from && { gte: toDate(from) }), ...(to && { lte: toDate(to) }) },
    }),
  };

  // The extra sort keys keep the order stable, so a page never repeats or skips a row.
  const orderBy = [{ [sortBy]: order }, { createdAt: 'desc' }, { id: 'asc' }];

  const [total, rows] = await Promise.all([
    prisma.expense.count({ where }),
    prisma.expense.findMany({
      where,
      orderBy,
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        group: { select: { name: true, currency: true } },
        paidBy: userSummary,
        splits: { where: { userId: actor.id }, select: { amount: true } },
      },
    }),
  ]);

  return {
    expenses: rows.map((row) => ({
      id: row.id,
      description: row.description,
      amount: row.amount,
      currency: row.group.currency,
      category: row.category,
      splitType: row.splitType,
      date: toIsoDate(row.date),
      groupId: row.groupId,
      groupName: row.group.name,
      paidBy: row.paidBy,
      yourShare: row.splits[0]?.amount ?? 0,
    })),
    pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
  };
}