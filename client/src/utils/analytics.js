import { formatMoney } from './formatMoney';

export const PERIOD_OPTIONS = [
  { value: '3m', label: 'Last 3 months' },
  { value: '6m', label: 'Last 6 months' },
  { value: '12m', label: 'Last 12 months' },
  { value: 'year', label: 'This year' },
  { value: 'all', label: 'All time' },
];

const pad = (number) => String(number).padStart(2, '0');
const isoOf = (year, monthIndex, day) => `${year}-${pad(monthIndex + 1)}-${pad(day)}`;

// The first and last day a period covers, as "YYYY-MM-DD" in the person's own calendar.
// The last day is the end of the current month, so a chart always runs up to this month.
// "All time" has no limits.
export function periodRange(period, today = new Date()) {
  const year = today.getFullYear();
  const month = today.getMonth();
  const lastDay = new Date(year, month + 1, 0).getDate();

  if (period === 'year') return { from: isoOf(year, 0, 1), to: isoOf(year, 11, 31) };

  const months = { '3m': 3, '6m': 6, '12m': 12 }[period];
  if (!months) return {};

  const start = new Date(year, month - (months - 1), 1);
  return { from: isoOf(start.getFullYear(), start.getMonth(), 1), to: isoOf(year, month, lastDay) };
}

// "2026-11" -> "Nov 26"
export function monthLabel(monthKey) {
  const [year, month] = monthKey.split('-').map(Number);
  return new Date(year, month - 1, 1).toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
}

// A short axis label such as "₹4k", "₹1.2L" or "$2.5M", from whole minor units.
export function compactAmount(minorUnits, currency) {
  const symbol = formatMoney(0, { currency }).replace(/0\.00$/, '');
  const major = Math.round(minorUnits / 100);
  const lakh = currency === 'INR';
  const [big, bigLabel] = lakh ? [100_000, 'L'] : [1_000_000, 'M'];

  if (major >= big) return `${symbol}${Number((major / big).toFixed(1))}${bigLabel}`;
  if (major >= 1000) return `${symbol}${Number((major / 1000).toFixed(1))}k`;
  return `${symbol}${major}`;
}

// One colour per category, always the same, chosen to be told apart.
export const CATEGORY_COLORS = {
  FOOD: '#6750d8',
  TRAVEL: '#2b7bb9',
  SHOPPING: '#b04a8f',
  ENTERTAINMENT: '#d9772b',
  ACCOMMODATION: '#2f8f6b',
  GROCERIES: '#8a8a3a',
  UTILITIES: '#c2453a',
  OTHER: '#6b7280',
};
export const categoryColor = (category) => CATEGORY_COLORS[category] ?? CATEGORY_COLORS.OTHER;