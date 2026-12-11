import { prisma } from '../config/db.js';
import { AppError } from '../utils/AppError.js';
import { shapeActivities } from '../utils/activityReport.js';

export async function listActivity(actor, { page, pageSize, groupId }) {
  const memberships = await prisma.groupMember.findMany({
    where: { userId: actor.id },
    select: { group: { select: { id: true, name: true } } },
  });
  const groups = new Map(memberships.map((membership) => [membership.group.id, membership.group.name]));

  if (groupId && !groups.has(groupId)) throw new AppError(404, 'Group not found'); // same answer for outsiders

  const scope = groupId ? [groupId] : [...groups.keys()];
  if (scope.length === 0) {
    return { activities: [], pagination: { page, pageSize, total: 0, totalPages: 1 } };
  }

  const where = { groupId: { in: scope } };
  const [total, rows] = await Promise.all([
    prisma.activity.count({ where }),
    prisma.activity.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: { id: true, groupId: true, userId: true, action: true, description: true, metadata: true, createdAt: true },
    }),
  ]);

  // People are looked up separately, so this does not depend on how the tables are linked.
  const userIds = [...new Set(rows.map((row) => row.userId).filter(Boolean))];
  const people = userIds.length > 0 ? await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } }) : [];
  const users = new Map(people.map((person) => [person.id, person.name]));

  return {
    activities: shapeActivities(rows, { users, groups }),
    pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
  };
}