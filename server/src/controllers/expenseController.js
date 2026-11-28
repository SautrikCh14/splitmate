import * as expenseService from '../services/expenseService.js';

export async function previewExpense(req, res) {
  const preview = await expenseService.previewExpense(req.user, req.body);
  res.json({ preview });
}

export async function createExpense(req, res) {
  const expense = await expenseService.createExpense(req.user, req.body);
  res.status(201).json({ expense });
}

export async function listExpenses(req, res) {
  res.json(await expenseService.listExpenses(req.user, req.validatedQuery));
}

export async function getExpense(req, res) {
  const expense = await expenseService.getExpense(req.user, req.params.id);
  res.json({ expense });
}

export async function updateExpense(req, res) {
  const expense = await expenseService.updateExpense(req.user, req.params.id, req.body);
  res.json({ expense });
}

export async function deleteExpense(req, res) {
  await expenseService.deleteExpense(req.user, req.params.id);
  res.json({ message: 'Expense deleted' });
}