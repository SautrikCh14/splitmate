import api from './api';

const forExpense = (expenseId) => `/expenses/${encodeURIComponent(expenseId)}/comments`;
const forComment = (commentId) => `/comments/${encodeURIComponent(commentId)}`;

export async function listComments(expenseId) {
  const { data } = await api.get(forExpense(expenseId));
  return data.comments;
}

export async function addComment(expenseId, content) {
  const { data } = await api.post(forExpense(expenseId), { content });
  return data.comment;
}

export async function editComment(commentId, content) {
  const { data } = await api.put(forComment(commentId), { content });
  return data.comment;
}

export async function deleteComment(commentId) {
  await api.delete(forComment(commentId));
}