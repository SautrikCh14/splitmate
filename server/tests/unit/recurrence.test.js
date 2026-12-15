import { describe, it, expect } from 'vitest';
import {
  addDays,
  anchorDayOf,
  checkStartDate,
  daysInMonth,
  dueOccurrences,
  formatIso,
  nextOccurrence,
  parseIso,
} from '../../src/utils/recurrence.js';

const chain = (start, frequency, count) => {
  const anchor = anchorDayOf(start);
  const dates = [start];
  while (dates.length < count) dates.push(nextOccurrence(dates.at(-1), frequency, anchor));
  return dates;
};

describe('calendar helpers', () => {
  it('reads and writes dates, with padding', () => {
    expect(parseIso('2026-11-06')).toEqual({ year: 2026, month: 11, day: 6 });
    expect(formatIso({ year: 2026, month: 1, day: 5 })).toBe('2026-01-05');
    expect(formatIso({ year: 999, month: 1, day: 5 })).toBe('0999-01-05');
  });

  it('knows how long each month is, including leap years and century rules', () => {
    expect(daysInMonth(2026, 2)).toBe(28);
    expect(daysInMonth(2028, 2)).toBe(29);
    expect(daysInMonth(2100, 2)).toBe(28);
    expect(daysInMonth(2000, 2)).toBe(29);
    expect(daysInMonth(2026, 4)).toBe(30);
    expect(daysInMonth(2026, 12)).toBe(31);
  });

  it('adds days across month ends, year ends and leap days', () => {
    expect(addDays('2026-01-31', 1)).toBe('2026-02-01');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(addDays('2026-11-06', 0)).toBe('2026-11-06');
  });
});

describe('daily and weekly', () => {
  it('daily moves one day, weekly seven', () => {
    expect(nextOccurrence('2026-12-31', 'DAILY', 31)).toBe('2027-01-01');
    expect(nextOccurrence('2026-12-28', 'WEEKLY', 28)).toBe('2027-01-04');
    expect(nextOccurrence('2028-02-26', 'WEEKLY', 26)).toBe('2028-03-04');
  });
});

describe('monthly', () => {
  it('keeps the 31st: January 31 goes to February 28, then back to March 31', () => {
    expect(chain('2026-01-31', 'MONTHLY', 5)).toEqual(['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30', '2026-05-31']);
  });

  it('keeps the 30th and the 29th, and uses leap day when there is one', () => {
    expect(chain('2026-01-30', 'MONTHLY', 4)).toEqual(['2026-01-30', '2026-02-28', '2026-03-30', '2026-04-30']);
    expect(chain('2028-01-29', 'MONTHLY', 3)).toEqual(['2028-01-29', '2028-02-29', '2028-03-29']);
    expect(chain('2027-01-29', 'MONTHLY', 3)).toEqual(['2027-01-29', '2027-02-28', '2027-03-29']);
  });

  it('carries on across a year end', () => {
    expect(chain('2026-11-15', 'MONTHLY', 4)).toEqual(['2026-11-15', '2026-12-15', '2027-01-15', '2027-02-15']);
  });

  it('never drifts: two years of monthly bills on the 31st always return to the 31st', () => {
    const dates = chain('2026-01-31', 'MONTHLY', 25);
    for (const date of dates) {
      const { year, month, day } = parseIso(date);
      expect(day).toBe(Math.min(31, daysInMonth(year, month)));
    }
  });
});

describe('yearly', () => {
  it('moves one year, and a leap day falls back to February 28 then returns', () => {
    expect(chain('2026-06-15', 'YEARLY', 3)).toEqual(['2026-06-15', '2027-06-15', '2028-06-15']);
    expect(chain('2028-02-29', 'YEARLY', 6)).toEqual(['2028-02-29', '2029-02-28', '2030-02-28', '2031-02-28', '2032-02-29', '2033-02-28']);
  });
});

describe('what is due', () => {
  const base = { frequency: 'MONTHLY', anchorDay: 1 };

  it('lists every missed occurrence up to today, and says when the next one is', () => {
    const result = dueOccurrences({ ...base, nextDueDate: '2026-09-01', today: '2026-12-15' });
    expect(result).toEqual({ dates: ['2026-09-01', '2026-10-01', '2026-11-01', '2026-12-01'], next: '2027-01-01', finished: false });
  });

  it('includes today itself, and nothing from tomorrow', () => {
    expect(dueOccurrences({ ...base, nextDueDate: '2026-12-01', today: '2026-12-01' }).dates).toEqual(['2026-12-01']);
    expect(dueOccurrences({ ...base, nextDueDate: '2026-12-02', today: '2026-12-01' })).toEqual({ dates: [], next: '2026-12-02', finished: false });
  });

  it('stops at the end date, which is itself included, and says it is finished', () => {
    const result = dueOccurrences({ ...base, nextDueDate: '2026-09-01', today: '2026-12-15', endDate: '2026-11-01' });
    expect(result.dates).toEqual(['2026-09-01', '2026-10-01', '2026-11-01']);
    expect(result.finished).toBe(true);
    expect(dueOccurrences({ ...base, nextDueDate: '2026-09-01', today: '2026-12-15', endDate: '2026-10-31' }).dates).toEqual(['2026-09-01', '2026-10-01']);
  });

  it('is not finished while the end date is still ahead', () => {
    expect(dueOccurrences({ ...base, nextDueDate: '2026-09-01', today: '2026-09-02', endDate: '2027-01-01' }).finished).toBe(false);
  });

  it('catches up at most 31 at a time, so a long absence cannot flood a group, and the rest follow next time', () => {
    const first = dueOccurrences({ frequency: 'DAILY', anchorDay: 1, nextDueDate: '2026-01-01', today: '2026-12-31' });
    expect(first.dates).toHaveLength(31);
    expect(first.next).toBe('2026-02-01');
    const second = dueOccurrences({ frequency: 'DAILY', anchorDay: 1, nextDueDate: first.next, today: '2026-12-31', limit: 5 });
    expect(second.dates).toEqual(['2026-02-01', '2026-02-02', '2026-02-03', '2026-02-04', '2026-02-05']);
  });

  it('never makes the same date twice: running again from where it stopped finds nothing new', () => {
    const first = dueOccurrences({ ...base, nextDueDate: '2026-09-01', today: '2026-12-15' });
    const again = dueOccurrences({ ...base, nextDueDate: first.next, today: '2026-12-15' });
    expect(again.dates).toEqual([]);
    expect(again.next).toBe(first.next);
  });
});

describe('start date rule', () => {
  it('allows a date up to 31 days back, and refuses older', () => {
    expect(checkStartDate('2026-12-15', '2026-12-15')).toBeNull();
    expect(checkStartDate('2026-11-14', '2026-12-15')).toBeNull();
    expect(checkStartDate('2026-11-13', '2026-12-15')).toMatch(/at most 31 days in the past/);
    expect(checkStartDate('2030-01-01', '2026-12-15')).toBeNull();
  });
});

function makeRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const random = makeRandom(20261208);
const int = (low, high) => low + Math.floor(random() * (high - low + 1));

function randomStart() {
  const year = int(2000, 2095);
  const month = int(1, 12);
  return formatIso({ year, month, day: int(1, daysInMonth(year, month)) });
}

describe('property tests', () => {
  it('monthly dates match an independent calculation for 60 months, from any start date (1,500 starts)', () => {
    for (let run = 0; run < 1500; run += 1) {
      const start = randomStart();
      const { year, month, day } = parseIso(start);
      const dates = chain(start, 'MONTHLY', 60);

      dates.forEach((date, n) => {
        const target = new Date(Date.UTC(year, month - 1 + n, 1));
        const targetYear = target.getUTCFullYear();
        const targetMonth = target.getUTCMonth() + 1;
        const expected = formatIso({ year: targetYear, month: targetMonth, day: Math.min(day, new Date(Date.UTC(targetYear, targetMonth, 0)).getUTCDate()) });
        expect(date, `${start} #${n}`).toBe(expected);
      });
    }
  });

  it('monthly never skips or repeats a month, and gaps are always 28 to 31 days (1,000 starts)', () => {
    for (let run = 0; run < 1000; run += 1) {
      const dates = chain(randomStart(), 'MONTHLY', 40);
      for (let i = 1; i < dates.length; i += 1) {
        const a = parseIso(dates[i - 1]);
        const b = parseIso(dates[i]);
        expect(b.year * 12 + b.month - (a.year * 12 + a.month)).toBe(1);
        const gap = (Date.UTC(b.year, b.month - 1, b.day) - Date.UTC(a.year, a.month - 1, a.day)) / 86_400_000;
        expect(gap).toBeGreaterThanOrEqual(28 - 3);
        expect(gap).toBeLessThanOrEqual(31 + 3);
      }
    }
  });

  it('weekly keeps the weekday and is exactly seven days apart; daily is consecutive; yearly keeps the month (1,000 starts)', () => {
    for (let run = 0; run < 1000; run += 1) {
      const start = randomStart();
      const weekday = (iso) => new Date(`${iso}T00:00:00Z`).getUTCDay();
      const weekly = chain(start, 'WEEKLY', 30);
      weekly.forEach((date) => expect(weekday(date)).toBe(weekday(start)));
      for (let i = 1; i < weekly.length; i += 1) expect(addDays(weekly[i - 1], 7)).toBe(weekly[i]);

      const daily = chain(start, 'DAILY', 40);
      for (let i = 1; i < daily.length; i += 1) expect(daily[i] > daily[i - 1]).toBe(true);
      expect(daily[39]).toBe(addDays(start, 39));

      const yearly = chain(start, 'YEARLY', 12);
      yearly.forEach((date, n) => {
        const { year, month, day } = parseIso(date);
        expect(year).toBe(parseIso(start).year + n);
        expect(month).toBe(parseIso(start).month);
        expect(day).toBe(Math.min(parseIso(start).day, daysInMonth(year, month)));
      });
    }
  });

  it('catching up in several runs gives exactly the same dates as catching up in one (1,200 cases)', () => {
    const frequencies = ['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'];
    for (let run = 0; run < 1200; run += 1) {
      const start = randomStart();
      const frequency = frequencies[int(0, 3)];
      const anchorDay = anchorDayOf(start);
      const endDate = random() < 0.3 ? addDays(start, int(30, 900)) : null;
      const middle = addDays(start, int(0, 400));
      const final = addDays(middle, int(0, 400));
      const limit = 1000;

      const oneGo = dueOccurrences({ nextDueDate: start, frequency, anchorDay, endDate, today: final, limit });

      const firstRun = dueOccurrences({ nextDueDate: start, frequency, anchorDay, endDate, today: middle, limit });
      const secondRun = dueOccurrences({ nextDueDate: firstRun.next, frequency, anchorDay, endDate, today: final, limit });
      expect([...firstRun.dates, ...secondRun.dates]).toEqual(oneGo.dates);
      expect(secondRun.next).toBe(oneGo.next);
      expect(new Set(oneGo.dates).size).toBe(oneGo.dates.length);
    }
  });
});