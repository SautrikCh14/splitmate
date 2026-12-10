import { prisma } from '../config/db.js';
import { AppError } from '../utils/AppError.js';
import { can } from '../utils/permissions.js';
import { netBalancesOf } from '../utils/balanceReport.js';
import { checkSettlement, SettlementError } from '../utils/settlementRules.js';
import { loadLedger } from './balanceService.js';

const toDate = (value) => new Date(`${value}T00:00:00.000Z`);
const toIsoDate = (date) => date.toISOString().slice(0, 10);
const userSummary = { select: { id: true, name: true } };

// The caller's role in the payment's group comes along, so the response can say whether they
// may cancel it.
const detailInclude = (userId) => ({
  group: { select: { name: true, currency: true, members: { where: { userId }, select: { role: true } } } },
  paidBy: userSummary,
  paidTo: userSummary,
});

function fieldError(field, message) {
  return new AppError(400, message, { [field]: message });
}

// The two people involved, or a group owner or admin, may record or cancel a payment.
function mayHandle(role, settlement, userId) {
  return settlement.paidById === userId || settlement.paidToId === userId || can(role, 'settlement:record-any');
}

function toDetail(settlement, userId) {
  const role = settlement.group.members[0]?.role;
  return {
    id: settlement.id,
    groupId: settlement.groupId,
    groupName: settlement.group.name,
    currency: settlement.group.currency,
    paidBy: settlement.paidBy,
    paidTo: settlement.paidTo,
    amount: settlement.amount, // integer paise
    paymentMethod: settlement.paymentMethod,
    status: settlement.status,
    date: toIsoDate(settlement.date),
    notes: settlement.notes,
    createdAt: settlement.createdAt,
    canVoid: settlement.status === 'COMPLETED' && mayHandle(role, settlement, userId),
  };
}

// While a payment is being checked and saved, the group's row is locked, so two payments made
// at the same moment cannot both pass the overpayment check.
const lockGroup = (tx, groupId) => tx.$queryRaw`SELECT "id" FROM "groups" WHERE "id" = ${groupId} FOR UPDATE`;

export async function createSettlement(actor, input) {
  const members = await prisma.groupMember.findMany({
    where: { groupId: input.groupId },
    orderBy: [{ joinedAt: 'asc' }, { id: 'asc' }],
    include: { user: userSummary },
  });

  const membership = members.find((member) => member.userId === actor.id);
  if (!membership) throw new AppError(404, 'Group not found');

  const names = new Map(members.map((member) => [member.userId, member.user.name]));
  if (!names.has(input.paidById)) throw fieldError('paidById', 'The person who paid must be a member of the group');
  if (!names.has(input.paidToId)) throw fieldError('paidToId', 'The person who was paid must be a member of the group');

  const involved = actor.id === input.paidById || actor.id === input.paidToId;
  if (!involved && !can(membership.role, 'settlement:record-any')) {
    throw new AppError(403, 'You can only record payments that you made or received');
  }

  const settlement = await prisma.$transaction(async (tx) => {
    await lockGroup(tx, input.groupId);

    const net = netBalancesOf(await loadLedger(input.groupId, tx));
    try {
      checkSettlement({
        net,
        paidById: input.paidById,
        paidToId: input.paidToId,
        amount: input.amount,
        nameOf: (userId) => names.get(userId),
      });
    } catch (error) {
      if (error instanceof SettlementError) throw new AppError(400, error.message, error.fields);
      throw error;
    }

    const created = await tx.settlement.create({
      data: {
        groupId: input.groupId,
        paidById: input.paidById,
        paidToId: input.paidToId,
        amount: input.amount,
        paymentMethod: input.paymentMethod,
        date: toDate(input.date),
        notes: input.notes ?? null,
      },
      include: detailInclude(actor.id),
    });

    await tx.activity.create({
      data: {
        groupId: input.groupId,
        userId: actor.id,
        action: 'SETTLEMENT_RECORDED',
        description: `${names.get(input.paidById)} paid ${names.get(input.paidToId)}`,
        metadata: { settlementId: created.id, paidById: input.paidById, paidToId: input.paidToId, amount: input.amount },
      },
    });
    return created;
  });

  return toDetail(settlement, actor.id);
}

async function loadSettlementFor(actor, settlementId) {
  const settlement = await prisma.settlement.findUnique({ where: { id: settlementId }, include: detailInclude(actor.id) });
  if (!settlement) throw new AppError(404, 'Payment not found');

  const membership = await prisma.groupMember.findUnique({
    where: { userId_groupId: { userId: actor.id, groupId: settlement.groupId } },
  });
  // Someone outside the group gets the same answer as for a payment that does not exist.
  if (!membership) throw new AppError(404, 'Payment not found');
  return { settlement, membership };
}

export async function getSettlement(actor, settlementId) {
  const { settlement } = await loadSettlementFor(actor, settlementId);
  return toDetail(settlement, actor.id);
}

// A payment is cancelled, never deleted, so the history stays honest.
export async function voidSettlement(actor, settlementId) {
  const { settlement, membership } = await loadSettlementFor(actor, settlementId);
  if (!mayHandle(membership.role, settlement, actor.id)) {
    throw new AppError(403, 'Only the people involved, or a group admin, can cancel this payment');
  }

  const updated = await prisma.$transaction(async (tx) => {
    await lockGroup(tx, settlement.groupId);

    const current = await tx.settlement.findUnique({ where: { id: settlementId } });
    if (current.status === 'VOIDED') throw new AppError(409, 'This payment has already been cancelled');

    // Cancelling brings the debt back, so both people must still be around to owe and be owed it.
    const stillHere = await tx.groupMember.count({
      where: { groupId: settlement.groupId, userId: { in: [settlement.paidById, settlement.paidToId] } },
    });
    if (stillHere !== 2) {
      throw new AppError(409, 'Both people must still be in the group to cancel a payment');
    }

    const voided = await tx.settlement.update({
      where: { id: settlementId },
      data: { status: 'VOIDED' },
      include: detailInclude(actor.id),
    });

    await tx.activity.create({
      data: {
        groupId: settlement.groupId,
        userId: actor.id,
        action: 'SETTLEMENT_VOIDED',
        description: `${settlement.paidBy.name}’s payment to ${settlement.paidTo.name} was cancelled`,
        metadata: { settlementId, paidById: settlement.paidById, paidToId: settlement.paidToId, amount: settlement.amount },
      },
    });
    return voided;
  });

  return toDetail(updated, actor.id);
}

export async function listSettlements(actor, query) {
  const { page, pageSize, groupId, status, from, to } = query;

  const where = {
    group: { members: { some: { userId: actor.id } } }, // only groups the caller belongs to
    ...(groupId && { groupId }),
    ...(status && { status }),
    ...((from || to) && { date: { ...(from && { gte: toDate(from) }), ...(to && { lte: toDate(to) }) } }),
  };

  const [total, rows] = await Promise.all([
    prisma.settlement.count({ where }),
    prisma.settlement.findMany({
      where,
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: detailInclude(actor.id),
    }),
  ]);

  return {
    settlements: rows.map((row) => toDetail(row, actor.id)),
    pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
  };
}