import { describe, it, expect } from 'vitest';
import { addMonths, buildAnalytics, monthOf, monthsBetween } from '../../src/utils/analyticsMath.js';
import { allocateProportionally, computeSplits } from '../../src/utils/splitMath.js';

const equal = (paidById, amount, people, date, category = 'FOOD') => ({
  paidById,
  amount,
  date,
  category,
  splits: computeSplits({ total: amount, splitType: 'EQUAL', participants: people.map((userId) => ({ userId })) }),
});
const three = ['alex', 'rahul', 'aman'];
const names = { alex: 'Alex', rahul: 'Rahul', aman: 'Aman' };
const nameOf = (id) => names[id] ?? 'Former member';

describe('months', () => {
  it('reads and moves through months, across year ends', () => {
    expect(monthOf('2026-11-06')).toBe('2026-11');
    expect(addMonths('2026-11', 1)).toBe('2026-12');
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2027-01', -1)).toBe('2026-12');
    expect(addMonths('2026-03', -14)).toBe('2025-01');
    expect(addMonths('2026-05', 0)).toBe('2026-05');
  });

  it('lists every month in a range, inclusive', () => {
    expect(monthsBetween('2026-11', '2027-02')).toEqual(['2026-11', '2026-12', '2027-01', '2027-02']);
    expect(monthsBetween('2026-05', '2026-05')).toEqual(['2026-05']);
    expect(monthsBetween('2026-06', '2026-05')).toEqual([]);
  });
});

describe('the figures', () => {
  const expenses = [
    equal('alex', 150000, three, '2026-10-31', 'FOOD'),
    equal('rahul', 90000, three, '2026-11-01', 'TRAVEL'),
    equal('aman', 60000, three, '2026-11-15', 'FOOD'),
  ];
  const report = buildAnalytics({ expenses, userId: 'alex', nameOf });

  it('totals what was spent, what I consumed and what I paid', () => {
    expect(report.totals).toEqual({ spent: 300000, yourShare: 100000, youPaid: 150000, expenseCount: 3 });
  });

  it('groups by month, with 31 October and 1 November in different months', () => {
    expect(report.monthly).toEqual([
      { month: '2026-10', spent: 150000, yourShare: 50000 },
      { month: '2026-11', spent: 150000, yourShare: 50000 },
    ]);
  });

  it('groups by category, biggest first, with exact percentages', () => {
    expect(report.categories).toEqual([
      { category: 'FOOD', spent: 210000, yourShare: 70000, count: 2, sharePercent: 7000 },
      { category: 'TRAVEL', spent: 90000, yourShare: 30000, count: 1, sharePercent: 3000 },
    ]);
  });

  it('shows who paid and who consumed, with the net (matching the balances)', () => {
    expect(report.members).toEqual([
      { userId: 'alex', name: 'Alex', paid: 150000, share: 100000, net: 50000 },
      { userId: 'rahul', name: 'Rahul', paid: 90000, share: 100000, net: -10000 },
      { userId: 'aman', name: 'Aman', paid: 60000, share: 100000, net: -40000 },
    ]);
  });

  it('gives me a zero share for expenses I am not part of', () => {
    const other = buildAnalytics({ expenses: [equal('rahul', 5000, ['rahul', 'aman'], '2026-11-02')], userId: 'alex', nameOf });
    expect(other.totals).toMatchObject({ spent: 5000, yourShare: 0, youPaid: 0 });
  });
});

describe('the monthly series', () => {
  it('fills months with no spending so a chart has no gaps', () => {
    const report = buildAnalytics({
      expenses: [equal('alex', 1000, ['alex'], '2026-01-10'), equal('alex', 2000, ['alex'], '2026-04-03')],
      userId: 'alex',
    });
    expect(report.monthly.map((m) => [m.month, m.spent])).toEqual([
      ['2026-01', 1000], ['2026-02', 0], ['2026-03', 0], ['2026-04', 2000],
    ]);
  });

  it('covers the whole requested range, even months before and after any spending', () => {
    const report = buildAnalytics({
      expenses: [equal('alex', 1000, ['alex'], '2026-03-10')],
      userId: 'alex',
      from: '2026-01-01',
      to: '2026-05-31',
    });
    expect(report.monthly.map((m) => m.month)).toEqual(['2026-01', '2026-02', '2026-03', '2026-04', '2026-05']);
    expect(report.monthly.map((m) => m.spent)).toEqual([0, 0, 1000, 0, 0]);
  });

  it('handles the year end and a leap day', () => {
    const report = buildAnalytics({
      expenses: [
        equal('alex', 100, ['alex'], '2027-12-31'),
        equal('alex', 200, ['alex'], '2028-01-01'),
        equal('alex', 400, ['alex'], '2028-02-29'),
      ],
      userId: 'alex',
    });
    expect(report.monthly.map((m) => [m.month, m.spent])).toEqual([['2027-12', 100], ['2028-01', 200], ['2028-02', 400]]);
  });

  it('is empty when there is nothing, or just zero months when a range is given', () => {
    const none = buildAnalytics({ expenses: [], userId: 'alex' });
    expect(none).toEqual({ totals: { spent: 0, yourShare: 0, youPaid: 0, expenseCount: 0 }, monthly: [], categories: [], members: [] });
    const ranged = buildAnalytics({ expenses: [], userId: 'alex', from: '2026-01-01', to: '2026-03-31' });
    expect(ranged.monthly.map((m) => m.spent)).toEqual([0, 0, 0]);
    expect(ranged.categories).toEqual([]);
  });
});

describe('category percentages', () => {
  it('always add up to exactly 100.00%, even when thirds do not divide', () => {
    const report = buildAnalytics({
      expenses: ['FOOD', 'TRAVEL', 'OTHER'].map((category) => equal('alex', 100, ['alex'], '2026-11-01', category)),
      userId: 'alex',
    });
    expect(report.categories.map((c) => c.sharePercent)).toEqual([3334, 3333, 3333]);
  });

  it('breaks ties by category name, so the order is always the same', () => {
    const report = buildAnalytics({
      expenses: ['TRAVEL', 'FOOD'].map((category) => equal('alex', 500, ['alex'], '2026-11-01', category)),
      userId: 'alex',
    });
    expect(report.categories.map((c) => c.category)).toEqual(['FOOD', 'TRAVEL']);
  });
});

describe('people', () => {
  it('includes people who only paid or only consumed, and names former members', () => {
    const report = buildAnalytics({
      expenses: [{ paidById: 'ghost', amount: 1000, date: '2026-11-01', category: 'FOOD', splits: [{ userId: 'rahul', amount: 1000 }] }],
      userId: 'alex',
      nameOf,
    });
    expect(report.members).toEqual([
      { userId: 'ghost', name: 'Former member', paid: 1000, share: 0, net: 1000 },
      { userId: 'rahul', name: 'Rahul', paid: 0, share: 1000, net: -1000 },
    ]);
  });
});

// ---- property tests --------------------------------------------------------------------------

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
const random = makeRandom(20261205);
const int = (low, high) => low + Math.floor(random() * (high - low + 1));
const CATEGORIES = ['FOOD', 'TRAVEL', 'SHOPPING', 'ENTERTAINMENT', 'ACCOMMODATION', 'GROCERIES', 'UTILITIES', 'OTHER'];

function randomExpenses() {
  const ids = Array.from({ length: int(1, 6) }, (_, i) => `u${i}`);
  return {
    ids,
    expenses: Array.from({ length: int(0, 25) }, () => {
      const people = ids.filter(() => random() < 0.6);
      const chosen = people.length > 0 ? people : [ids[0]];
      const amount = int(1, random() < 0.2 ? 5_000_000 : 30_000);
      const kind = ['EQUAL', 'SHARES'][int(0, 1)];
      const values = chosen.map(() => int(1, 5));
      const splits = computeSplits({ total: amount, splitType: kind, participants: chosen.map((userId, i) => ({ userId, value: values[i] })) });
      const date = `${int(2025, 2027)}-${String(int(1, 12)).padStart(2, '0')}-${String(int(1, 28)).padStart(2, '0')}`;
      return { paidById: ids[int(0, ids.length - 1)], amount, date, category: CATEGORIES[int(0, 7)], splits };
    }),
  };
}

describe('property tests', () => {
  it('every way of slicing the same expenses adds up to the same total (1,500 sets)', () => {
    for (let run = 0; run < 1500; run += 1) {
      const { ids, expenses } = randomExpenses();
      const report = buildAnalytics({ expenses, userId: ids[0] });

      // independent total, using BigInt
      const total = Number(expenses.reduce((sum, e) => sum + BigInt(e.amount), 0n));
      const sum = (rows, key) => rows.reduce((acc, row) => acc + row[key], 0);

      expect(report.totals.spent).toBe(total);
      expect(sum(report.monthly, 'spent')).toBe(total);
      expect(sum(report.categories, 'spent')).toBe(total);
      expect(sum(report.members, 'paid')).toBe(total);
      expect(sum(report.members, 'share')).toBe(total); // everything spent is somebody's share
      expect(sum(report.members, 'net')).toBe(0);
      expect(sum(report.monthly, 'yourShare')).toBe(report.totals.yourShare);
      expect(sum(report.categories, 'yourShare')).toBe(report.totals.yourShare);
      expect(report.totals.expenseCount).toBe(expenses.length);
      expect(sum(report.categories, 'count')).toBe(expenses.length);
      if (total > 0) expect(sum(report.categories, 'sharePercent')).toBe(10_000);
    }
  });

  it('my share, summed over everyone, is the total; and each month is where the date says (800 sets)', () => {
    for (let run = 0; run < 800; run += 1) {
      const { ids, expenses } = randomExpenses();
      const everyone = ids.map((id) => buildAnalytics({ expenses, userId: id }).totals.yourShare);
      expect(everyone.reduce((a, b) => a + b, 0)).toBe(expenses.reduce((s, e) => s + e.amount, 0));

      const report = buildAnalytics({ expenses, userId: ids[0] });
      for (const row of report.monthly) {
        // independent: read year and month from a real date, not by slicing the text
        const expected = expenses
          .filter((e) => {
            const d = new Date(`${e.date}T00:00:00Z`);
            return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}` === row.month;
          })
          .reduce((sum, e) => sum + e.amount, 0);
        expect(row.spent).toBe(expected);
      }
    }
  });

  it('months are contiguous, in order, and cover the first to the last expense (800 sets)', () => {
    for (let run = 0; run < 800; run += 1) {
      const { expenses } = randomExpenses();
      const { monthly } = buildAnalytics({ expenses, userId: 'u0' });
      if (expenses.length === 0) {
        expect(monthly).toEqual([]);
        continue;
      }
      const keys = expenses.map((e) => monthOf(e.date)).sort();
      expect(monthly[0].month).toBe(keys[0]);
      expect(monthly.at(-1).month).toBe(keys.at(-1));
      for (let i = 1; i < monthly.length; i += 1) expect(monthly[i].month).toBe(addMonths(monthly[i - 1].month, 1));
    }
  });

  it('the percentages match an independent allocation of the category totals (500 sets)', () => {
    for (let run = 0; run < 500; run += 1) {
      const { expenses } = randomExpenses();
      const { categories } = buildAnalytics({ expenses, userId: 'u0' });
      if (categories.length === 0) continue;
      expect(categories.map((c) => c.sharePercent)).toEqual(allocateProportionally(10_000, categories.map((c) => c.spent)));
    }
  });
});