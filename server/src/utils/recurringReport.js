import { can } from './permissions.js';
import { upcomingDates } from './recurrence.js';

const FORMER_MEMBER = 'Former member';

export function recurringStatus(row) {
  if (row.isActive) return 'ACTIVE';
  if (row.endDate && row.nextDueDate > row.endDate) return 'FINISHED';
  return 'PAUSED';
}

export function shapeRecurring(row, { groups, names, roles, viewerId }) {
  const config = row.splitConfig ?? { participants: [] };
  const status = recurringStatus(row);
  const nameOf = (userId) => names.get(userId) ?? FORMER_MEMBER;
  const group = groups.get(row.groupId);

  return {
    id: row.id,
    groupId: row.groupId,
    groupName: group?.name ?? '',
    currency: group?.currency ?? '',
    description: row.description,
    amount: row.amount,
    category: row.category,
    splitType: row.splitType,
    frequency: row.frequency,
    nextDueDate: row.nextDueDate,
    endDate: row.endDate,
    lastGeneratedAt: row.lastGeneratedAt,
    status,
    pausedReason: status === 'PAUSED' ? (config.pausedReason ?? null) : null,
    paidBy: { id: row.paidById, name: nameOf(row.paidById) },
    createdBy: { id: row.createdById, name: nameOf(row.createdById) },
    participants: config.participants.map((person) => ({ userId: person.userId, name: nameOf(person.userId), value: person.value ?? null })),
    upcoming:
      status === 'ACTIVE'
        ? upcomingDates({ nextDueDate: row.nextDueDate, frequency: row.frequency, anchorDay: config.anchorDay, endDate: row.endDate, count: 3 })
        : [],
    canManage: row.createdById === viewerId || can(roles.get(row.groupId), 'recurring:manage-any'),
  };
}