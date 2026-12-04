import { describe, it, expect } from 'vitest';
import {
  assertBalanced,
  computeNetBalances,
  computePairwiseDebts,
  debtsForUser,
  simplifyDebts,
} from '../../src/utils/balanceMath.js';
import { allocateProportionally, computeSplits } from '../../src/utils/splitMath.js';

const net = (object) => new Map(Object.entries(object));
const toObject = (map) => Object.fromEntries(map);
const sum = (values) => [...values].reduce((a, b) => a + b, 0);

// An expense whose splits come from the real splitting code.
function expense(paidById, amount, people, splitType = 'EQUAL', values = []) {
  const participants = people.map((userId, index) => ({ userId, value: values[index] }));
  return { paidById, amount, splits: computeSplits({ total: amount, splitType, participants }) };
}
const payment = (paidById, paidToId, amount, status = 'COMPLETED') => ({ paidById, paidToId, amount, status });

// Applies payments to balances, to check a settlement plan really settles everyone.
function applyTransfers(balances, transfers) {
  const result = new Map(balances);
  for (const t of transfers) {
    result.set(t.from, result.get(t.from) + t.amount);
    result.set(t.to, result.get(t.to) - t.amount);
  }
  return result;
}

describe('net balances', () => {
  it('works out the spec example: Alex paid 1500, Rahul 900, Aman 600, all shared equally', () => {
    const expenses = [
      expense('alex', 150000, ['alex', 'rahul', 'aman']),
      expense('rahul', 90000, ['alex', 'rahul', 'aman']),
      expense('aman', 60000, ['alex', 'rahul', 'aman']),
    ];
    const balances = computeNetBalances({ memberIds: ['alex', 'rahul', 'aman'], expenses });
    expect(toObject(balances)).toEqual({ alex: 50000, rahul: -10000, aman: -40000 });
    expect(sum(balances.values())).toBe(0);
  });

  it('lets the payer be outside the split, and counts people with no activity as zero', () => {
    const balances = computeNetBalances({ memberIds: ['a', 'b', 'c'], expenses: [expense('a', 1000, ['b'])] });
    expect(toObject(balances)).toEqual({ a: 1000, b: -1000, c: 0 });
  });

  it('keeps the leftover paise exactly: ₹100 shared three ways', () => {
    const balances = computeNetBalances({ memberIds: ['a', 'b', 'c'], expenses: [expense('a', 10000, ['a', 'b', 'c'])] });
    expect(toObject(balances)).toEqual({ a: 6666, b: -3333, c: -3333 }); // a paid 10000 and owes 3334
    expect(sum(balances.values())).toBe(0);
  });

  it('a payment moves the payer’s balance up and the receiver’s down', () => {
    const expenses = [expense('a', 1000, ['b'])]; // b owes a 1000
    const after = computeNetBalances({ memberIds: ['a', 'b'], expenses, settlements: [payment('b', 'a', 400)] });
    expect(toObject(after)).toEqual({ a: 600, b: -600 });
    const settled = computeNetBalances({ memberIds: ['a', 'b'], expenses, settlements: [payment('b', 'a', 1000)] });
    expect(toObject(settled)).toEqual({ a: 0, b: 0 });
  });

  it('paying too much turns the debt around', () => {
    const balances = computeNetBalances({ memberIds: ['a', 'b'], expenses: [expense('a', 1000, ['b'])], settlements: [payment('b', 'a', 1500)] });
    expect(toObject(balances)).toEqual({ a: -500, b: 500 });
  });

  it('ignores cancelled payments', () => {
    const balances = computeNetBalances({
      memberIds: ['a', 'b'],
      expenses: [expense('a', 1000, ['b'])],
      settlements: [payment('b', 'a', 1000, 'VOIDED')],
    });
    expect(toObject(balances)).toEqual({ a: 1000, b: -1000 });
  });

  it('refuses amounts that are not whole paise', () => {
    expect(() => computeNetBalances({ expenses: [{ paidById: 'a', amount: 10.5, splits: [] }] })).toThrow(/whole number/);
    expect(() => computeNetBalances({ settlements: [payment('a', 'b', 0.1)] })).toThrow(/whole number/);
  });

  it('flags inconsistent data instead of hiding it', () => {
    expect(() => assertBalanced(net({ a: 100, b: -99 }))).toThrow(/instead of 0/);
    expect(() => assertBalanced(net({ a: 100, b: -100 }))).not.toThrow();
  });

  it('stays exact with very large totals', () => {
    const expenses = Array.from({ length: 300 }, (_, i) => expense(i % 2 ? 'a' : 'b', 1_000_000_000, ['a', 'b', 'c']));
    const balances = computeNetBalances({ memberIds: ['a', 'b', 'c'], expenses });
    expect(sum(balances.values())).toBe(0);
    expect(Number.isSafeInteger(balances.get('a'))).toBe(true);
  });
});

describe('who owes whom (pairs)', () => {
  it('nets each pair in one direction', () => {
    const expenses = [expense('a', 1000, ['a', 'b']), expense('b', 400, ['a', 'b'])]; // b owes a 500, a owes b 200
    expect(computePairwiseDebts({ expenses })).toEqual([{ debtorId: 'b', creditorId: 'a', amount: 300 }]);
  });

  it('drops pairs that cancel out, and applies payments', () => {
    const expenses = [expense('a', 1000, ['b'])];
    expect(computePairwiseDebts({ expenses, settlements: [payment('b', 'a', 1000)] })).toEqual([]);
    expect(computePairwiseDebts({ expenses, settlements: [payment('b', 'a', 300)] })).toEqual([{ debtorId: 'b', creditorId: 'a', amount: 700 }]);
    expect(computePairwiseDebts({ expenses, settlements: [payment('b', 'a', 1000, 'VOIDED')] })).toEqual([{ debtorId: 'b', creditorId: 'a', amount: 1000 }]);
    expect(computePairwiseDebts({ expenses, settlements: [payment('b', 'a', 1200)] })).toEqual([{ debtorId: 'a', creditorId: 'b', amount: 200 }]);
  });

  it('separates what you are owed from what you owe', () => {
    const expenses = [expense('a', 3000, ['a', 'b', 'c']), expense('b', 900, ['a', 'b'])];
    const debts = computePairwiseDebts({ expenses });
    const mine = debtsForUser(debts, 'a');
    // b owes a 1000, but a owes b 450 for the second expense, so b owes a 550 net; c owes a 1000
    expect(mine.owedToYou.sort((x, y) => (x.userId < y.userId ? -1 : 1))).toEqual([
      { userId: 'b', amount: 550 },
      { userId: 'c', amount: 1000 },
    ]);
    expect(mine.youOwe).toEqual([]);
    expect(debtsForUser(debts, 'c').youOwe).toEqual([{ userId: 'a', amount: 1000 }]);
    expect(debtsForUser(debts, 'b').youOwe).toEqual([{ userId: 'a', amount: 550 }]);
  });
});

describe('simplified settlements', () => {
  it('matches the spec example: Alex +500, Rahul −300, Aman −200', () => {
    const transfers = simplifyDebts(net({ alex: 500, rahul: -300, aman: -200 }), ['alex', 'rahul', 'aman']);
    expect(transfers).toEqual([
      { from: 'rahul', to: 'alex', amount: 300 },
      { from: 'aman', to: 'alex', amount: 200 },
    ]);
  });

  it('settles the three-friends expense example with two payments', () => {
    const transfers = simplifyDebts(net({ alex: 50000, rahul: -10000, aman: -40000 }), ['alex', 'rahul', 'aman']);
    expect(transfers).toEqual([
      { from: 'rahul', to: 'alex', amount: 10000 },
      { from: 'aman', to: 'alex', amount: 40000 },
    ]);
  });

  it('needs no payments when everyone is square', () => {
    expect(simplifyDebts(net({ a: 0, b: 0 }))).toEqual([]);
    expect(simplifyDebts(new Map())).toEqual([]);
  });

  it('is smarter than one payment per debt: independent pairs stay independent', () => {
    // a/b and c/d are separate: two payments, not three
    const transfers = simplifyDebts(net({ a: 500, b: -500, c: 300, d: -300 }), ['a', 'b', 'c', 'd']);
    expect(transfers).toHaveLength(2);
  });

  it('refuses balances that do not add up to zero', () => {
    expect(() => simplifyDebts(net({ a: 100, b: -50 }))).toThrow(/instead of 0/);
  });

  it('gives the same plan every time, and uses the join order to break ties', () => {
    const balances = net({ a: 100, b: 100, c: -100, d: -100 });
    const first = simplifyDebts(balances, ['a', 'b', 'c', 'd']);
    for (let i = 0; i < 20; i += 1) expect(simplifyDebts(balances, ['a', 'b', 'c', 'd'])).toEqual(first);
    expect(first).toEqual([
      { from: 'c', to: 'a', amount: 100 },
      { from: 'd', to: 'b', amount: 100 },
    ]);
  });

  it('copes with a big group using the fast method', () => {
    const balances = new Map();
    let total = 0;
    for (let i = 0; i < 29; i += 1) {
      const value = (i % 2 ? -1 : 1) * (1000 + i * 37);
      balances.set(`u${i}`, value);
      total += value;
    }
    balances.set('u29', -total);
    const transfers = simplifyDebts(balances);
    expect(transfers.length).toBeLessThanOrEqual(29);
    for (const value of applyTransfers(balances, transfers).values()) expect(value).toBe(0);
  });
});

// ---------------------------------------------------------------------------------------------
// Property tests: random groups with random expenses and payments.
// ---------------------------------------------------------------------------------------------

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
const random = makeRandom(20261201);
const int = (low, high) => low + Math.floor(random() * (high - low + 1));
const pick = (list) => list[int(0, list.length - 1)];

function randomExpense(ids) {
  const payer = pick(ids);
  const chosen = ids.filter(() => random() < 0.6);
  const people = chosen.length > 0 ? chosen : [pick(ids)];
  const amount = int(1, random() < 0.2 ? 5_000_000 : 20_000);
  const kind = pick(['EQUAL', 'EXACT', 'PERCENTAGE', 'SHARES']);
  let values = [];
  if (kind === 'EXACT') values = allocateProportionally(amount, people.map(() => int(1, 9)));
  if (kind === 'PERCENTAGE') values = allocateProportionally(10_000, people.map(() => int(1, 9)));
  if (kind === 'SHARES') values = people.map(() => int(1, 6));
  return expense(payer, amount, people, kind, values);
}

function randomScenario(count) {
  const ids = Array.from({ length: count }, (_, i) => `u${i}`);
  const expenses = Array.from({ length: int(0, 10) }, () => randomExpense(ids));
  const settlements = Array.from({ length: int(0, 5) }, () => {
    const from = pick(ids);
    const to = pick(ids.filter((id) => id !== from));
    return payment(from, to, int(1, 15_000), random() < 0.2 ? 'VOIDED' : 'COMPLETED');
  });
  return { ids, expenses, settlements };
}

// Independent reference: exact BigInt arithmetic, organised differently (person by person).
function referenceNet({ ids, expenses, settlements }) {
  const result = {};
  for (const id of ids) {
    let total = 0n;
    for (const e of expenses) {
      if (e.paidById === id) total += BigInt(e.amount);
      for (const s of e.splits) if (s.userId === id) total -= BigInt(s.amount);
    }
    for (const p of settlements) {
      if (p.status === 'VOIDED') continue;
      if (p.paidById === id) total += BigInt(p.amount);
      if (p.paidToId === id) total -= BigInt(p.amount);
    }
    result[id] = Number(total);
  }
  return result;
}

// Independent reference for the true minimum number of payments: classic exhaustive search.
function fewestPayments(values) {
  const debts = values.filter((v) => v !== 0);
  function search(start) {
    while (start < debts.length && debts[start] === 0) start += 1;
    if (start === debts.length) return 0;
    let best = Infinity;
    for (let i = start + 1; i < debts.length; i += 1) {
      if (debts[i] * debts[start] < 0) {
        debts[i] += debts[start];
        best = Math.min(best, 1 + search(start + 1));
        debts[i] -= debts[start];
      }
    }
    return best;
  }
  return search(0);
}

describe('property tests', () => {
  it('balances always add up to zero and match an independent calculation (1,500 groups)', () => {
    for (let run = 0; run < 1500; run += 1) {
      const scenario = randomScenario(int(2, 8));
      const balances = computeNetBalances({ memberIds: scenario.ids, expenses: scenario.expenses, settlements: scenario.settlements });
      expect(sum(balances.values())).toBe(0);
      expect(toObject(balances)).toEqual(referenceNet(scenario));
    }
  });

  it('each person’s pair debts add up to their net balance (1,500 groups)', () => {
    for (let run = 0; run < 1500; run += 1) {
      const scenario = randomScenario(int(2, 8));
      const balances = computeNetBalances({ memberIds: scenario.ids, expenses: scenario.expenses, settlements: scenario.settlements });
      const debts = computePairwiseDebts({ expenses: scenario.expenses, settlements: scenario.settlements });

      for (const id of scenario.ids) {
        const { owedToYou, youOwe } = debtsForUser(debts, id);
        expect(sum(owedToYou.map((d) => d.amount)) - sum(youOwe.map((d) => d.amount))).toBe(balances.get(id));
      }
      for (const d of debts) expect(d.amount).toBeGreaterThan(0);
      const pairs = debts.map((d) => [d.debtorId, d.creditorId].sort().join('|'));
      expect(new Set(pairs).size).toBe(pairs.length); // each pair appears once
    }
  });

  it('the settlement plan clears every balance, never pays a wrong way round, and is the true minimum (1,200 groups)', () => {
    for (let run = 0; run < 1200; run += 1) {
      const scenario = randomScenario(int(2, 9));
      const balances = computeNetBalances({ memberIds: scenario.ids, expenses: scenario.expenses, settlements: scenario.settlements });
      const transfers = simplifyDebts(balances, scenario.ids);

      for (const t of transfers) {
        expect(Number.isSafeInteger(t.amount) && t.amount > 0).toBe(true);
        expect(balances.get(t.from)).toBeLessThan(0); // only people who owe pay
        expect(balances.get(t.to)).toBeGreaterThan(0); // only people who are owed receive
      }
      for (const value of applyTransfers(balances, transfers).values()) expect(value).toBe(0);

      const nonZero = [...balances.values()].filter((v) => v !== 0);
      expect(transfers.length).toBeLessThanOrEqual(Math.max(0, nonZero.length - 1));
      expect(transfers.length).toBe(fewestPayments(nonZero)); // no plan can do better
    }
  });

  it('paying the suggested plan settles every balance (500 groups)', () => {
    for (let run = 0; run < 500; run += 1) {
      const scenario = randomScenario(int(2, 8));
      const balances = computeNetBalances({ memberIds: scenario.ids, expenses: scenario.expenses, settlements: scenario.settlements });
      const paidOff = simplifyDebts(balances, scenario.ids).map((t) => payment(t.from, t.to, t.amount));
      const all = [...scenario.settlements, ...paidOff];

      const after = computeNetBalances({ memberIds: scenario.ids, expenses: scenario.expenses, settlements: all });
      for (const value of after.values()) expect(value).toBe(0);

      // Some pair debts may remain (a loop such as a owes b, b owes c, c owes a), but they cancel out:
      // every person is owed exactly as much as they owe.
      const debts = computePairwiseDebts({ expenses: scenario.expenses, settlements: all });
      for (const id of scenario.ids) {
        const { owedToYou, youOwe } = debtsForUser(debts, id);
        expect(sum(owedToYou.map((d) => d.amount)) - sum(youOwe.map((d) => d.amount))).toBe(0);
      }
    }
  });

  it('paying every pair debt directly clears the pair list and every balance (500 groups)', () => {
    for (let run = 0; run < 500; run += 1) {
      const scenario = randomScenario(int(2, 8));
      const debts = computePairwiseDebts({ expenses: scenario.expenses, settlements: scenario.settlements });
      const paidOff = debts.map((d) => payment(d.debtorId, d.creditorId, d.amount));
      const all = [...scenario.settlements, ...paidOff];

      expect(computePairwiseDebts({ expenses: scenario.expenses, settlements: all })).toEqual([]);
      const after = computeNetBalances({ memberIds: scenario.ids, expenses: scenario.expenses, settlements: all });
      for (const value of after.values()) expect(value).toBe(0);
    }
  });

  it('is deterministic, and the order of the input does not change how many payments are needed', () => {
    for (let run = 0; run < 300; run += 1) {
      const scenario = randomScenario(int(3, 8));
      const balances = computeNetBalances({ memberIds: scenario.ids, expenses: scenario.expenses, settlements: scenario.settlements });
      const first = simplifyDebts(balances, scenario.ids);
      expect(simplifyDebts(balances, scenario.ids)).toEqual(first);
      const reversed = simplifyDebts(balances, [...scenario.ids].reverse());
      expect(reversed).toHaveLength(first.length);
    }
  });
});