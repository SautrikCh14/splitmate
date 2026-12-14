import { prisma } from '../config/db.js';
import { AppError } from '../utils/AppError.js';
import { can } from '../utils/permissions.js';
import { shapeComment } from '../utils/commentReport.js';

export const MAX_COMMENTS = 500;

const author = { select: { id: true, name: true } };

async function requireMembership(actor, groupId, notFoundMessage) {
  const membership = await prisma.groupMember.findUnique({
    where: { userId_groupId: { userId: actor.id, groupId } },
  });
  if (!membership) throw new AppError(404, notFoundMessage);
  return membership;
}

async function loadExpense(actor, expenseId) {
  const expense = await prisma.expense.findUnique({ where: { id: expenseId }, select: { id: true, groupId: true } });
  if (!expense) throw new AppError(404, 'Expense not found');
  const membership = await requireMembership(actor, expense.groupId, 'Expense not found');
  return { expense, membership };
}

async function loadComment(actor, commentId) {
  const comment = await prisma.expenseComment.findUnique({
    where: { id: commentId },
    include: { user: author, expense: { select: { groupId: true } } },
  });
  if (!comment) throw new AppError(404, 'Comment not found');
  const membership = await requireMembership(actor, comment.expense.groupId, 'Comment not found');
  return { comment, membership };
}

const moderates = (membership) => can(membership.role, 'comment:delete-any');

export async function listComments(actor, expenseId) {
  const { membership } = await loadExpense(actor, expenseId);
  const rows = await prisma.expenseComment.findMany({
    where: { expenseId },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    take: MAX_COMMENTS,
    include: { user: author },
  });
  return rows.map((row) => shapeComment(row, actor.id, moderates(membership)));
}

export async function addComment(actor, expenseId, input) {
  const { membership } = await loadExpense(actor, expenseId);
  const row = await prisma.expenseComment.create({
    data: { expenseId, userId: actor.id, content: input.content },
    include: { user: author },
  });
  return shapeComment(row, actor.id, moderates(membership));
}

export async function editComment(actor, commentId, input) {
  const { comment, membership } = await loadComment(actor, commentId);
  if (comment.userId !== actor.id) throw new AppError(403, 'You can only edit your own comments');
  const row = await prisma.expenseComment.update({
    where: { id: commentId },
    data: { content: input.content },
    include: { user: author },
  });
  return shapeComment(row, actor.id, moderates(membership));
}

export async function deleteComment(actor, commentId) {
  const { comment, membership } = await loadComment(actor, commentId);
  if (comment.userId !== actor.id && !moderates(membership)) {
    throw new AppError(403, 'You can only delete your own comments');
  }
  await prisma.expenseComment.delete({ where: { id: commentId } });
}