
const FORMER_MEMBER = 'Former member';
const SYSTEM = 'System';

export function shapeActivities(rows, { users, groups }) {
  return rows.map((row) => ({
    id: row.id,
    action: row.action,
    description: row.description,
    groupId: row.groupId,
    groupName: groups.get(row.groupId) ?? 'Unknown group',
    actor: row.userId
      ? { id: row.userId, name: users.get(row.userId) ?? FORMER_MEMBER }
      : { id: null, name: SYSTEM }, // an event nobody in particular caused
    metadata: row.metadata ?? null,
    createdAt: row.createdAt,
  }));
}