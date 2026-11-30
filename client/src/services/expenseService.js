import api from './api';

export async function previewExpense(values) {
  const { data } = await api.post('/expenses/preview', values);
  return data.preview;
}

export async function createExpense(values) {
  const { data } = await api.post('/expenses', values);
  return data.expense;
}