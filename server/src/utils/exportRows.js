import { formatMinorUnits } from './splitMath.js';
import { toCsv } from './csv.js';

const CATEGORY_LABELS = {
  FOOD: 'Food',
  TRAVEL: 'Travel',
  SHOPPING: 'Shopping',
  ENTERTAINMENT: 'Entertainment',
  ACCOMMODATION: 'Accommodation',
  GROCERIES: 'Groceries',
  UTILITIES: 'Utilities',
  OTHER: 'Other',
};
const SPLIT_LABELS = { EQUAL: 'Equal', EXACT: 'Exact amounts', PERCENTAGE: 'Percentage', SHARES: 'Shares' };
const METHOD_LABELS = { CASH: 'Cash', UPI: 'UPI', BANK_TRANSFER: 'Bank transfer', OTHER: 'Other' };
const STATUS_LABELS = { COMPLETED: 'Completed', VOIDED: 'Cancelled' };

export const EXPENSE_HEADERS = [
  'Date',
  'Group',
  'Description',
  'Category',
  'Paid by',
  'Amount',
  'Currency',
  'Split type',
  'Split between',
  'Notes',
  'Added by',
];

export const SETTLEMENT_HEADERS = ['Date', 'Group', 'Paid by', 'Paid to', 'Amount', 'Currency', 'Method', 'Status', 'Notes'];

export function buildExpensesCsv(expenses) {
  const rows = expenses.map((expense) => [
    expense.date,
    expense.groupName,
    expense.description,
    CATEGORY_LABELS[expense.category] ?? expense.category,
    expense.paidByName,
    formatMinorUnits(expense.amount),
    expense.currency,
    SPLIT_LABELS[expense.splitType] ?? expense.splitType,
    expense.splits.map((split) => `${split.name}: ${formatMinorUnits(split.amount)}`).join('; '),
    expense.notes ?? '',
    expense.createdByName,
  ]);
  return toCsv(EXPENSE_HEADERS, rows);
}

export function buildSettlementsCsv(settlements) {
  const rows = settlements.map((settlement) => [
    settlement.date,
    settlement.groupName,
    settlement.paidByName,
    settlement.paidToName,
    formatMinorUnits(settlement.amount),
    settlement.currency,
    METHOD_LABELS[settlement.paymentMethod] ?? settlement.paymentMethod,
    STATUS_LABELS[settlement.status] ?? settlement.status,
    settlement.notes ?? '',
  ]);
  return toCsv(SETTLEMENT_HEADERS, rows);
}