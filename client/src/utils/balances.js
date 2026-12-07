import { formatMoney } from './formatMoney';

export const TONE_CLASS = { positive: 'text-positive', negative: 'text-negative', muted: 'text-muted' };

// A balance in words, from the person's own point of view. `amount` is in minor units:
// positive means they are owed money, negative means they owe it.
export function describeBalance(amount, currency) {
  if (amount > 0) return { text: `You’re owed ${formatMoney(amount, { currency })}`, tone: 'positive' };
  if (amount < 0) return { text: `You owe ${formatMoney(-amount, { currency })}`, tone: 'negative' };
  return { text: 'Settled up', tone: 'muted' };
}

export function balanceTone(amount) {
  if (amount > 0) return 'positive';
  if (amount < 0) return 'negative';
  return 'muted';
}

// Which currency's totals to show first: the person's preferred one if they have it.
export function pickSummary(summaries, preferredCurrency) {
  return summaries.find((summary) => summary.currency === preferredCurrency) ?? summaries[0] ?? null;
}

export const EMPTY_SUMMARY = { youOwe: 0, owedToYou: 0, net: 0, totalGroupExpenses: 0 };

// The link used by every "Settle up" button. The settlement screen reads these details.
export function settleLink({ groupId, userId, amount, direction }) {
  const params = new URLSearchParams({ group: groupId, with: userId, amount: String(amount), direction });
  return `/settlements?${params.toString()}`;
}