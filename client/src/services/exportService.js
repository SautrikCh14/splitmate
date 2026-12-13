import { downloadFile } from './download';

const withoutBlanks = (params) => Object.fromEntries(Object.entries(params).filter(([, value]) => value));

export function exportExpenses(params = {}) {
  return downloadFile('/exports/expenses', withoutBlanks(params), 'splitmate-expenses.csv');
}

export function exportPayments(params = {}) {
  return downloadFile('/exports/settlements', withoutBlanks(params), 'splitmate-payments.csv');
}