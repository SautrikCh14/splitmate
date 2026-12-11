
import { allocateProportionally } from './splitMath.js';

const FORMER_MEMBER = 'Former member';

export const monthOf = (isoDate) => isoDate.slice(0, 7); 
export function addMonths(monthKey, count) {
  const [year, month] = monthKey.split('-').map(Number);
  const index = year * 12 + (month - 1) + count;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
}

export function monthsBetween(firstKey, lastKey) {
  const months = [];
  for (let key = firstKey; key <= lastKey; key = addMonths(key, 1)) months.push(key);
  return months;
}


export function buildAnalytics({ expenses, userId, nameOf = () => FORMER_MEMBER, from, to }) {
  const monthly = new Map();
  const categories = new Map();
  const people = new Map();
  const totals = { spent: 0, yourShare: 0, youPaid: 0, expenseCount: expenses.length };

  const person = (id) => {
    if (!people.has(id)) people.set(id, { userId: id, paid: 0, share: 0 });
    return people.get(id);
  };

  for (const expense of expenses) {
    let mine = 0;
    for (const split of expense.splits) {
      person(split.userId).share += split.amount;
      if (split.userId === userId) mine += split.amount;
    }
    person(expense.paidById).paid += expense.amount;

    totals.spent += expense.amount;
    totals.yourShare += mine;
    if (expense.paidById === userId) totals.youPaid += expense.amount;

    const key = monthOf(expense.date);
    const month = monthly.get(key) ?? { month: key, spent: 0, yourShare: 0 };
    month.spent += expense.amount;
    month.yourShare += mine;
    monthly.set(key, month);

    const category = categories.get(expense.category) ?? { category: expense.category, spent: 0, yourShare: 0, count: 0 };
    category.spent += expense.amount;
    category.yourShare += mine;
    category.count += 1;
    categories.set(expense.category, category);
  }

  const found = [...monthly.keys()].sort();
  const first = from ? monthOf(from) : found[0];
  const last = to ? monthOf(to) : (found.at(-1) ?? first);
  const monthKeys = first && last && first <= last ? monthsBetween(first, last) : [];

  const sortedCategories = [...categories.values()].sort((a, b) => b.spent - a.spent || a.category.localeCompare(b.category));
  // Percentages in hundredths of a percent that always add up to exactly 100.00%.
  const shares = totals.spent > 0 ? allocateProportionally(10_000, sortedCategories.map((entry) => entry.spent)) : [];

  return {
    totals,
    monthly: monthKeys.map((key) => monthly.get(key) ?? { month: key, spent: 0, yourShare: 0 }),
    categories: sortedCategories.map((entry, index) => ({ ...entry, sharePercent: shares[index] ?? 0 })),
    members: [...people.values()]
      .map((entry) => ({ ...entry, name: nameOf(entry.userId), net: entry.paid - entry.share }))
      .sort((a, b) => b.paid - a.paid || a.name.localeCompare(b.name) || a.userId.localeCompare(b.userId)),
  };
}