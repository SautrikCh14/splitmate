import { parseMoney, parsePercent, parseShares, toInputText } from './money';

export const CATEGORY_OPTIONS = [
  { value: 'FOOD', label: 'Food' },
  { value: 'TRAVEL', label: 'Travel' },
  { value: 'SHOPPING', label: 'Shopping' },
  { value: 'ENTERTAINMENT', label: 'Entertainment' },
  { value: 'ACCOMMODATION', label: 'Accommodation' },
  { value: 'GROCERIES', label: 'Groceries' },
  { value: 'UTILITIES', label: 'Utilities' },
  { value: 'OTHER', label: 'Other' },
];

export const SPLIT_METHODS = [
  { value: 'EQUAL', label: 'Equally' },
  { value: 'EXACT', label: 'Exact amounts' },
  { value: 'PERCENTAGE', label: 'Percentage' },
  { value: 'SHARES', label: 'Shares' },
];

// Today's date as "YYYY-MM-DD" in the person's own time zone (toISOString would use UTC
// and could show tomorrow's or yesterday's date late at night).
export function todayIso(now = new Date()) {
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

export function emptyForm(groupId = '') {
  return {
    groupId,
    description: '',
    amount: '',
    paidById: '',
    date: todayIso(),
    category: 'OTHER',
    notes: '',
    splitType: 'EQUAL',
    selected: {}, // userId -> true for everyone in the split
    values: { EXACT: {}, PERCENTAGE: {}, SHARES: {} }, // typed text, per method, per person
  };
}

// Once a group's members are known: everyone is in the split, the current user paid,
// and every share starts at 1.
export function applyGroupDefaults(form, members, myUserId) {
  const everyone = Object.fromEntries(members.map((member) => [member.userId, true]));
  const ones = Object.fromEntries(members.map((member) => [member.userId, '1']));
  return {
    ...form,
    paidById: members.some((member) => member.userId === myUserId) ? myUserId : (members[0]?.userId ?? ''),
    selected: everyone,
    values: { EXACT: {}, PERCENTAGE: {}, SHARES: ones },
  };
}

const VALUE_PARSERS = {
  EXACT: (text) => {
    const result = parseMoney(text);
    return result.error ? { error: result.error } : { value: result.minorUnits };
  },
  PERCENTAGE: (text) => {
    const result = parsePercent(text);
    return result.error ? { error: result.error } : { value: result.basisPoints };
  },
  SHARES: (text) => {
    const result = parseShares(text);
    return result.error ? { error: result.error } : { value: result.shares };
  },
};

// Turns the form into the request the server expects, or says what is wrong with it.
// `errors` is keyed by field name, or by userId for a problem with one person's value.
// With { forPreview: true } a missing description does not matter yet.
export function buildExpensePayload(form, members, { forPreview = false } = {}) {
  const errors = {};

  const description = form.description.trim();
  if (!forPreview) {
    if (!description) errors.description = 'Enter a description';
    else if (description.length > 100) errors.description = 'Description is too long (100 characters maximum)';
  }

  if (!form.groupId) errors.groupId = 'Choose a group';

  const amount = parseMoney(form.amount);
  if (amount.error) errors.amount = amount.error;
  else if (amount.minorUnits < 1) errors.amount = 'Enter an amount greater than zero';

  if (!form.paidById) errors.paidById = 'Choose who paid';
  if (!form.date) errors.date = 'Choose a date';

  const notes = form.notes.trim();
  if (!forPreview && notes.length > 500) errors.notes = 'Notes are too long (500 characters maximum)';

  const chosen = members.filter((member) => form.selected[member.userId]);
  if (chosen.length === 0) errors.participants = 'Choose at least one person to split with';

  const participants = chosen.map((member) => {
    if (form.splitType === 'EQUAL') return { userId: member.userId };
    const parsed = VALUE_PARSERS[form.splitType](form.values[form.splitType][member.userId] ?? '');
    if (parsed.error) {
      errors[member.userId] = parsed.error;
      return { userId: member.userId };
    }
    return { userId: member.userId, value: parsed.value };
  });

  if (Object.keys(errors).length > 0) return { ok: false, errors };

  return {
    ok: true,
    payload: {
      groupId: form.groupId,
      description: description || 'Expense',
      amount: amount.minorUnits,
      paidById: form.paidById,
      date: form.date,
      category: form.category,
      ...(notes && { notes }),
      splitType: form.splitType,
      participants,
    },
  };
}
export function categoryLabel(value) {
  return CATEGORY_OPTIONS.find((option) => option.value === value)?.label ?? value;
}

export function formFromExpense(expense) {
  const selected = {};
  const values = { EXACT: {}, PERCENTAGE: {}, SHARES: {} };

  for (const split of expense.splits) {
    selected[split.userId] = true;
    values.SHARES[split.userId] = '1';
    if (expense.splitType === 'EXACT') values.EXACT[split.userId] = toInputText(split.amount);
    if (expense.splitType === 'PERCENTAGE') values.PERCENTAGE[split.userId] = toInputText(split.percentage);
    if (expense.splitType === 'SHARES') values.SHARES[split.userId] = String(split.shares);
  }

  return {
    groupId: expense.groupId,
    description: expense.description,
    amount: toInputText(expense.amount),
    paidById: expense.paidBy.id,
    date: expense.date,
    category: expense.category,
    notes: expense.notes ?? '',
    splitType: expense.splitType,
    selected,
    values,
  };
}