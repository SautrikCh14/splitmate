export const EDITED_AFTER_MS = 1000;

export function shapeComment(row, viewerId, canModerate) {
  const own = row.userId === viewerId;
  return {
    id: row.id,
    expenseId: row.expenseId,
    content: row.content,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    edited: row.updatedAt.getTime() - row.createdAt.getTime() > EDITED_AFTER_MS,
    author: { id: row.user.id, name: row.user.name },
    canEdit: own,
    canDelete: own || canModerate,
  };
}