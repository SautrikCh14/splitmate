import { buildExpensePayload } from './expenseForm';
import { toInputText } from './money';

export const FREQUENCY_OPTIONS = [
  { value: 'DAILY', label: 'Every day' },
  { value: 'WEEKLY', label: 'Every week' },
  { value: 'MONTHLY', label: 'Every month' },
  { value: 'YEARLY', label: 'Every year' },
];

export const frequencyLabel = (value) => FREQUENCY_OPTIONS.find((option) => option.value === value)?.label ?? value;

export const MAX_DAYS_BACK = 31;

const SPLIT_WORDS = { EQUAL: 'equally', EXACT: 'by exact amounts', PERCENTAGE: 'by percentage', SHARES: 'by shares' };

export function addDays(iso, count) {
  const [year, month, day] = iso.split('-').map(Number);
  const moved = new Date(Date.UTC(year, month - 1, day + count));
  const pad = (number) => String(number).padStart(2, '0');
  return `${String(moved.getUTCFullYear()).padStart(4, '0')}-${pad(moved.getUTCMonth() + 1)}-${pad(moved.getUTCDate())}`;
}

export function isTooFarBack(date, today) {
  return date < addDays(today, -MAX_DAYS_BACK);
}

export function describeSplit(recurring) {
  const count = recurring.participants.length;
  return `Split ${SPLIT_WORDS[recurring.splitType]} between ${count} ${count === 1 ? 'person' : 'people'}`;
}

export function formFromRecurring(recurring) {
  const selected = {};
  const values = { EXACT: {}, PERCENTAGE: {}, SHARES: {} };

  for (const person of recurring.participants) {
    selected[person.userId] = true;
    values.SHARES[person.userId] = '1';
    if (recurring.splitType === 'EXACT') values.EXACT[person.userId] = toInputText(person.value);
    if (recurring.splitType === 'PERCENTAGE') values.PERCENTAGE[person.userId] = toInputText(person.value);
    if (recurring.splitType === 'SHARES') values.SHARES[person.userId] = String(person.value);
  }

  return {
    groupId: recurring.groupId,
    description: recurring.description,
    amount: toInputText(recurring.amount),
    paidById: recurring.paidBy.id,
    date: recurring.nextDueDate,
    category: recurring.category,
    notes: '',
    splitType: recurring.splitType,
    selected,
    values,
  };
}

export function buildRecurringPayload(form, members, { editing, frequency, endDate, today, originalDate }) {
  const built = buildExpensePayload(form, members);
  const errors = built.ok ? {} : { ...built.errors };

  if (!frequency) errors.frequency = 'Choose how often it repeats';

  const dateWord = editing ? 'next' : 'first';
  const unchanged = editing && form.date === originalDate;
  if (form.date && !unchanged && isTooFarBack(form.date, today)) {
    errors.date = `The ${dateWord} date can be at most ${MAX_DAYS_BACK} days in the past`;
  }
  if (endDate && form.date && endDate < form.date) {
    errors.endDate = `The end date must not be before the ${dateWord} date`;
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };

  const { groupId, description, amount, paidById, category, splitType, participants, date } = built.payload;
  const shared = { description, amount, paidById, category, splitType, participants, frequency, endDate: endDate || null };
  return {
    ok: true,
    payload: editing ? { ...shared, nextDueDate: date } : { groupId, ...shared, startDate: date },
  };
}