import { prisma } from '../config/db.js';
import { AppError } from '../utils/AppError.js';
import { can } from '../utils/permissions.js';
import { anchorDayOf, checkStartDate, firstOnOrAfter, MAX_CATCH_UP, nextOccurrence } from '../utils/recurrence.js';
import { planGeneration, planSplits } from '../utils/recurringPlan.js';
import { recurringStatus, shapeRecurring } from '../utils/recurringReport.js';

const toDate = (iso) => new Date(`${iso}T00:00:00.000Z`);
const toIso = (date) => date.toISOString().slice(0, 10);

export const todayIso = () => new Date().toISOString().slice(0, 10);

function fieldFailure(errors) {
  return new AppError(400, Object.values(errors)[0], errors);
}

async function loadMemberIds(client, groupId) {
  const members = await client.groupMember.findMany({
    where: { groupId },
    orderBy: [{ joinedAt: 'asc' }, { id: 'asc' }],
    select: { userId: true },
  });
  return members.map((member) => member.userId);
}

async function generateOne(recurringId, today) {
  return prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${recurringId}))`;

      const row = await tx.recurringExpense.findUnique({ where: { id: recurringId } });
      if (!row || !row.isActive) return { status: 'idle' };

      const due = toIso(row.nextDueDate);
      if (due > today) return { status: 'idle' };

      const endDate = row.endDate ? toIso(row.endDate) : null;
      if (endDate && due > endDate) {
        await tx.recurringExpense.update({ where: { id: recurringId }, data: { isActive: false } });
        return { status: 'idle' };
      }

      const config = row.splitConfig;
      const memberIds = await loadMemberIds(tx, row.groupId);
      const plan = planGeneration({
        memberIds,
        createdById: row.createdById,
        paidById: row.paidById,
        participants: config.participants,
        amount: row.amount,
        splitType: row.splitType,
      });

      if (plan.reason) {
        await tx.recurringExpense.update({
          where: { id: recurringId },
          data: { isActive: false, splitConfig: { ...config, pausedReason: plan.reason } },
        });
        return { status: 'paused', reason: plan.reason };
      }

      const existing = await tx.expense.findFirst({
        where: { recurringExpenseId: row.id, date: row.nextDueDate },
        select: { id: true },
      });

      let expenseId = existing?.id ?? null;
      if (!existing) {
        const created = await tx.expense.create({
          data: {
            description: row.description,
            amount: row.amount,
            paidById: row.paidById,
            createdById: row.createdById,
            groupId: row.groupId,
            category: row.category,
            splitType: row.splitType,
            date: row.nextDueDate,
            recurringExpenseId: row.id,
            splits: {
              create: plan.splits.map((split) => ({
                userId: split.userId,
                amount: split.amount,
                percentage: split.percentage,
                shares: split.shares,
              })),
            },
          },
          select: { id: true },
        });
        expenseId = created.id;

        await tx.activity.create({
          data: {
            groupId: row.groupId,
            userId: row.createdById,
            action: 'EXPENSE_ADDED',
            description: `Recurring expense “${row.description}” added`,
            metadata: { expenseId, recurringExpenseId: row.id, amount: row.amount, date: due },
          },
        });
      }

      const next = nextOccurrence(due, row.frequency, config.anchorDay);
      const finished = Boolean(endDate) && next > endDate;
      await tx.recurringExpense.update({
        where: { id: recurringId },
        data: { nextDueDate: toDate(next), lastGeneratedAt: new Date(), ...(finished && { isActive: false }) },
      });
      return { status: 'created', expenseId, date: due };
    },
    { timeout: 20000 }
  );
}

export async function processRecurring(recurringId, today = todayIso()) {
  const result = { created: 0, paused: null };
  for (let attempt = 0; attempt < MAX_CATCH_UP; attempt += 1) {
    const step = await generateOne(recurringId, today);
    if (step.status === 'paused') {
      result.paused = step.reason;
      break;
    }
    if (step.status !== 'created') break;
    result.created += 1;
  }
  return result;
}

export async function processDueRecurring({ today = todayIso(), groupIds = null } = {}) {
  const candidates = await prisma.recurringExpense.findMany({
    where: {
      isActive: true,
      nextDueDate: { lte: toDate(today) },
      ...(groupIds && { groupId: { in: groupIds } }),
    },
    select: { id: true },
  });

  const totals = { created: 0, paused: 0, failed: 0 };
  for (const { id } of candidates) {
    try {
      const result = await processRecurring(id, today);
      totals.created += result.created;
      if (result.paused) totals.paused += 1;
    } catch (error) {
      totals.failed += 1;
      console.error('A recurring expense could not be processed:', id, error.message);
    }
  }
  return totals;
}

async function loadContext(actor, groupIds) {
  const memberships = await prisma.groupMember.findMany({
    where: { userId: actor.id },
    select: { role: true, group: { select: { id: true, name: true, currency: true } } },
  });
  const groups = new Map(memberships.map((membership) => [membership.group.id, membership.group]));
  const roles = new Map(memberships.map((membership) => [membership.group.id, membership.role]));
  return { groups, roles, ids: groupIds ?? [...groups.keys()] };
}

async function shapeMany(rows, actor, context) {
  const userIds = [...new Set(rows.flatMap((row) => [row.paidById, row.createdById, ...(row.splitConfig?.participants ?? []).map((person) => person.userId)]))];
  const people = userIds.length > 0 ? await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } }) : [];
  const names = new Map(people.map((person) => [person.id, person.name]));
  return rows.map((row) =>
    shapeRecurring(
      { ...row, nextDueDate: toIso(row.nextDueDate), endDate: row.endDate ? toIso(row.endDate) : null },
      { groups: context.groups, names, roles: context.roles, viewerId: actor.id }
    )
  );
}

async function loadOwned(actor, recurringId) {
  const row = await prisma.recurringExpense.findUnique({ where: { id: recurringId } });
  if (!row) throw new AppError(404, 'Recurring expense not found');
  const membership = await prisma.groupMember.findUnique({
    where: { userId_groupId: { userId: actor.id, groupId: row.groupId } },
  });
  if (!membership) throw new AppError(404, 'Recurring expense not found');
  return { row, membership };
}

function requireManager(actor, row, membership) {
  if (row.createdById !== actor.id && !can(membership.role, 'recurring:manage-any')) {
    throw new AppError(403, 'Only the person who set this up, or a group owner or admin, can change it');
  }
}

async function present(actor, recurringId) {
  const row = await prisma.recurringExpense.findUnique({ where: { id: recurringId } });
  const context = await loadContext(actor, [row.groupId]);
  return (await shapeMany([row], actor, context))[0];
}

export async function listRecurring(actor) {
  const context = await loadContext(actor, null);
  if (context.ids.length === 0) return [];

  try {
    await processDueRecurring({ groupIds: context.ids });
  } catch (error) {
    console.error('Recurring expenses could not be brought up to date:', error.message);
  }

  const rows = await prisma.recurringExpense.findMany({
    where: { groupId: { in: context.ids } },
    orderBy: [{ isActive: 'desc' }, { nextDueDate: 'asc' }, { id: 'asc' }],
  });
  return shapeMany(rows, actor, context);
}

export async function createRecurring(actor, input) {
  const membership = await prisma.groupMember.findUnique({
    where: { userId_groupId: { userId: actor.id, groupId: input.groupId } },
  });
  if (!membership) throw new AppError(404, 'Group not found');

  const today = todayIso();
  const tooOld = checkStartDate(input.startDate, today);
  if (tooOld) throw fieldFailure({ startDate: tooOld });

  const memberIds = await loadMemberIds(prisma, input.groupId);
  const plan = planSplits({
    memberIds,
    paidById: input.paidById,
    participants: input.participants,
    amount: input.amount,
    splitType: input.splitType,
  });
  if (plan.errors) throw fieldFailure(plan.errors);

  const created = await prisma.recurringExpense.create({
    data: {
      groupId: input.groupId,
      createdById: actor.id,
      paidById: input.paidById,
      description: input.description,
      amount: input.amount,
      category: input.category,
      splitType: input.splitType,
      splitConfig: { participants: input.participants, anchorDay: anchorDayOf(input.startDate) },
      frequency: input.frequency,
      nextDueDate: toDate(input.startDate),
      endDate: input.endDate ? toDate(input.endDate) : null,
    },
  });

  if (input.startDate <= today) await processRecurring(created.id, today);
  return present(actor, created.id);
}

export async function updateRecurring(actor, recurringId, input) {
  const { row, membership } = await loadOwned(actor, recurringId);
  requireManager(actor, row, membership);

  const today = todayIso();
  const currentNext = toIso(row.nextDueDate);
  if (input.nextDueDate !== currentNext) {
    const tooOld = checkStartDate(input.nextDueDate, today);
    if (tooOld) throw fieldFailure({ nextDueDate: tooOld });
  }

  const memberIds = await loadMemberIds(prisma, row.groupId);
  const plan = planSplits({
    memberIds,
    paidById: input.paidById,
    participants: input.participants,
    amount: input.amount,
    splitType: input.splitType,
  });
  if (plan.errors) throw fieldFailure(plan.errors);

  const keepAnchor = input.nextDueDate === currentNext && input.frequency === row.frequency;
  const config = row.splitConfig;
  await prisma.recurringExpense.update({
    where: { id: recurringId },
    data: {
      description: input.description,
      amount: input.amount,
      paidById: input.paidById,
      category: input.category,
      splitType: input.splitType,
      frequency: input.frequency,
      nextDueDate: toDate(input.nextDueDate),
      endDate: input.endDate ? toDate(input.endDate) : null,
      splitConfig: {
        participants: input.participants,
        anchorDay: keepAnchor ? config.anchorDay : anchorDayOf(input.nextDueDate),
        ...(config.pausedReason && { pausedReason: config.pausedReason }),
      },
    },
  });
  return present(actor, recurringId);
}

export async function pauseRecurring(actor, recurringId) {
  const { row, membership } = await loadOwned(actor, recurringId);
  requireManager(actor, row, membership);
  if (!row.isActive) throw new AppError(409, 'This recurring expense is not running');

  await prisma.recurringExpense.update({ where: { id: recurringId }, data: { isActive: false } });
  return present(actor, recurringId);
}

export async function resumeRecurring(actor, recurringId) {
  const { row, membership } = await loadOwned(actor, recurringId);
  requireManager(actor, row, membership);

  const status = recurringStatus({
    isActive: row.isActive,
    endDate: row.endDate ? toIso(row.endDate) : null,
    nextDueDate: toIso(row.nextDueDate),
  });
  if (status === 'ACTIVE') throw new AppError(409, 'This recurring expense is already running');
  if (status === 'FINISHED') throw new AppError(409, 'This recurring expense has already ended');

  const config = row.splitConfig;
  const memberIds = await loadMemberIds(prisma, row.groupId);
  const plan = planGeneration({
    memberIds,
    createdById: row.createdById,
    paidById: row.paidById,
    participants: config.participants,
    amount: row.amount,
    splitType: row.splitType,
  });
  if (plan.reason) throw new AppError(409, `It cannot restart yet. ${plan.reason}. Edit it first.`);

  const today = todayIso();
  const next = firstOnOrAfter({
    nextDueDate: toIso(row.nextDueDate),
    frequency: row.frequency,
    anchorDay: config.anchorDay,
    today,
  });
  if (row.endDate && next > toIso(row.endDate)) throw new AppError(409, 'This recurring expense has already ended');

  const cleanConfig = { ...config };
  delete cleanConfig.pausedReason;
  await prisma.recurringExpense.update({
    where: { id: recurringId },
    data: { isActive: true, nextDueDate: toDate(next), splitConfig: cleanConfig },
  });
  return present(actor, recurringId);
}

export async function deleteRecurring(actor, recurringId) {
  const { row, membership } = await loadOwned(actor, recurringId);
  requireManager(actor, row, membership);
  await prisma.recurringExpense.delete({ where: { id: recurringId } });
}