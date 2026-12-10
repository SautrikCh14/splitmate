import { toInputText, parseMoney } from './money';
import { todayIso } from './expenseForm';

export const PAYMENT_METHOD_OPTIONS = [
  { value: 'CASH', label: 'Cash' },
  { value: 'UPI', label: 'UPI' },
  { value: 'BANK_TRANSFER', label: 'Bank transfer' },
  { value: 'OTHER', label: 'Other' },
];

export const methodLabel = (value) => PAYMENT_METHOD_OPTIONS.find((option) => option.value === value)?.label ?? value;

// The most that can be recorded from one person to another: the smaller of what the payer owes
// and what the receiver is owed. `members` carry each person's balance in the group.
export function maxPayment(members, paidById, paidToId) {
  const balanceOf = (userId) => members.find((member) => member.userId === userId)?.balance ?? 0;
  return Math.min(Math.max(0, -balanceOf(paidById)), Math.max(0, balanceOf(paidToId)));
}

// Turns the details carried by a "Settle up" link into form values. Anything that is not
// understood is ignored, so a mangled link just opens an empty form.
export function readSettleParams(searchParams, myUserId) {
  const groupId = searchParams.get('group') ?? '';
  const other = searchParams.get('with') ?? '';
  const direction = searchParams.get('direction');
  const rawAmount = searchParams.get('amount') ?? '';

  if (!groupId || !other || (direction !== 'pay' && direction !== 'receive')) {
    return { groupId, paidById: '', paidToId: '', amount: '' };
  }
  const amount = /^\d{1,10}$/.test(rawAmount) && Number(rawAmount) > 0 ? toInputText(Number(rawAmount)) : '';
  return {
    groupId,
    paidById: direction === 'pay' ? myUserId : other,
    paidToId: direction === 'pay' ? other : myUserId,
    amount,
  };
}

export function emptySettlementForm(prefill = {}) {
  return {
    groupId: prefill.groupId ?? '',
    paidById: prefill.paidById ?? '',
    paidToId: prefill.paidToId ?? '',
    amount: prefill.amount ?? '',
    date: todayIso(),
    paymentMethod: 'CASH',
    notes: '',
  };
}

// Turns the form into the request the server expects, or says what is wrong with it.
// `maxAmount` (when known) is the most that can be recorded between the two people.
export function buildSettlementPayload(form, maxAmount) {
  const errors = {};

  if (!form.groupId) errors.groupId = 'Choose a group';
  if (!form.paidById) errors.paidById = 'Choose who paid';
  if (!form.paidToId) errors.paidToId = 'Choose who was paid';
  else if (form.paidToId === form.paidById) errors.paidToId = 'A payment must go from one person to another';

  const amount = parseMoney(form.amount);
  if (amount.error) errors.amount = amount.error;
  else if (amount.minorUnits < 1) errors.amount = 'Enter an amount greater than zero';
  else if (maxAmount !== undefined && maxAmount !== null && amount.minorUnits > maxAmount) {
    errors.amount =
      maxAmount === 0
        ? 'There is nothing to settle between these two people'
        : `The most that can be recorded is ${toInputText(maxAmount)}`;
  }

  if (!form.date) errors.date = 'Choose a date';
  const notes = form.notes.trim();
  if (notes.length > 300) errors.notes = 'Notes are too long (300 characters maximum)';

  if (Object.keys(errors).length > 0) return { ok: false, errors };

  return {
    ok: true,
    payload: {
      groupId: form.groupId,
      paidById: form.paidById,
      paidToId: form.paidToId,
      amount: amount.minorUnits,
      paymentMethod: form.paymentMethod,
      date: form.date,
      ...(notes && { notes }),
    },
  };
}