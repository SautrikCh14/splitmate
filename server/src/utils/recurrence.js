export const FREQUENCIES = ['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'];
export const MAX_CATCH_UP = 31;

const pad = (number) => String(number).padStart(2, '0');

export function parseIso(iso) {
  const [year, month, day] = iso.split('-').map(Number);
  return { year, month, day };
}

export function formatIso({ year, month, day }) {
  return `${String(year).padStart(4, '0')}-${pad(month)}-${pad(day)}`;
}

export function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function addDays(iso, count) {
  const { year, month, day } = parseIso(iso);
  const moved = new Date(Date.UTC(year, month - 1, day + count));
  return formatIso({ year: moved.getUTCFullYear(), month: moved.getUTCMonth() + 1, day: moved.getUTCDate() });
}

export function anchorDayOf(startDate) {
  return parseIso(startDate).day;
}

export function nextOccurrence(iso, frequency, anchorDay) {
  if (frequency === 'DAILY') return addDays(iso, 1);
  if (frequency === 'WEEKLY') return addDays(iso, 7);

  const { year, month } = parseIso(iso);
  if (frequency === 'MONTHLY') {
    const index = year * 12 + (month - 1) + 1;
    const nextYear = Math.floor(index / 12);
    const nextMonth = (index % 12) + 1;
    return formatIso({ year: nextYear, month: nextMonth, day: Math.min(anchorDay, daysInMonth(nextYear, nextMonth)) });
  }
  if (frequency === 'YEARLY') {
    return formatIso({ year: year + 1, month, day: Math.min(anchorDay, daysInMonth(year + 1, month)) });
  }
  throw new Error(`Unknown frequency: ${frequency}`);
}

export function dueOccurrences({ nextDueDate, frequency, anchorDay, endDate = null, today, limit = MAX_CATCH_UP }) {
  const dates = [];
  let current = nextDueDate;

  while (current <= today && (!endDate || current <= endDate) && dates.length < limit) {
    dates.push(current);
    current = nextOccurrence(current, frequency, anchorDay);
  }

  return { dates, next: current, finished: Boolean(endDate) && current > endDate };
}

export function checkStartDate(startDate, today, maxDaysBack = 31) {
  if (startDate < addDays(today, -maxDaysBack)) {
    return `The first date can be at most ${maxDaysBack} days in the past`;
  }
  return null;
}
export function upcomingDates({ nextDueDate, frequency, anchorDay, endDate = null, count = 3 }) {
  const dates = [];
  let current = nextDueDate;
  while (dates.length < count && (!endDate || current <= endDate)) {
    dates.push(current);
    current = nextOccurrence(current, frequency, anchorDay);
  }
  return dates;
}

export function firstOnOrAfter({ nextDueDate, frequency, anchorDay, today }) {
  let current = nextDueDate;
  while (current < today) current = nextOccurrence(current, frequency, anchorDay);
  return current;
}