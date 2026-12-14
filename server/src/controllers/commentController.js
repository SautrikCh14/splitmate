import * as commentService from '../services/commentService.js';

export async function listComments(req, res) {
  res.json({ comments: await commentService.listComments(req.user, req.params.expenseId) });
}

export async function addComment(req, res) {
  const comment = await commentService.addComment(req.user, req.params.expenseId, req.body);
  res.status(201).json({ comment });
}

export async function editComment(req, res) {
  res.json({ comment: await commentService.editComment(req.user, req.params.id, req.body) });
}

export async function deleteComment(req, res) {
  await commentService.deleteComment(req.user, req.params.id);
  res.status(204).end();
}