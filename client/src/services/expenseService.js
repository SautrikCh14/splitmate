import api from './api';

const expensePath = (id) => `/expenses/${encodeURIComponent(id)}`;

export async function previewExpense(values) {
  const { data } = await api.post('/expenses/preview', values);
  return data.preview;
}

export async function createExpense(values) {
  const { data } = await api.post('/expenses', values);
  return data.expense;
}

// Returns { expenses, pagination }.
export async function listExpenses(params) {
  const { data } = await api.get('/expenses', { params });
  return data;
}

export async function getExpense(id) {
  const { data } = await api.get(expensePath(id));
  return data.expense;
}

export async function updateExpense(id, values) {
  const { data } = await api.put(expensePath(id), values);
  return data.expense;
}

export async function deleteExpense(id) {
  await api.delete(expensePath(id));
}