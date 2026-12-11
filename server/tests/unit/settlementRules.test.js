import { describe, it, expect } from 'vitest';
import { checkSettlement, owedBy, owedTo, settlementLimit, SettlementError } from '../../src/utils/settlementRules.js';
import { computeNetBalances, simplifyDebts } from '../../src/utils/balanceMath.js';
import { computeSplits } from '../../src/utils/splitMath.js';

const net = (object) => new Map(Object.entries(object));
const names = { alex: 'Alex', rahul: 'Rahul', aman: 'Aman' };
const nameOf = (id) => names[id] ?? id;
const attempt = (balances, paidById, paidToId, amount) => checkSettlement({ net: balances, paidById, paidToId, amount, nameOf });
const failure = (fn) => {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(SettlementError);
    return error;
  }
  throw new Error('expected a SettlementError');
};

const spec = net({ alex: 50000, rahul: -10000, aman: -40000 }); // Alex +500, Rahul −100, Aman −400

describe('how much can be settled', () => {
  it('reads what someone owes and is owed from their balance', () => {
    expect(owedBy(spec, 'rahul')).toBe(10000);
    expect(owedBy(spec, 'alex')).toBe(0);
    expect(owedTo(spec, 'alex')).toBe(50000);
    expect(owedTo(spec, 'rahul')).toBe(0);
    expect(owedBy(spec, 'nobody')).toBe(0);
  });

  it('the limit is the smaller of what the payer owes and what the receiver is owed', () => {
    expect(settlementLimit(spec, 'rahul', 'alex')).toBe(10000); // payer owes less
    expect(settlementLimit(spec, 'aman', 'alex')).toBe(40000);
    expect(settlementLimit(net({ a: 100, b: 300, c: -400 }), 'c', 'a')).toBe(100); // receiver is owed less
  });
});

describe('checking a payment', () => {
  it('allows up to the limit, including exactly the limit', () => {
    expect(attempt(spec, 'rahul', 'alex', 1)).toBe(10000);
    expect(attempt(spec, 'rahul', 'alex', 10000)).toBe(10000);
  });

  it('refuses one paisa more than the limit, saying what the limit is', () => {
    const error = failure(() => attempt(spec, 'rahul', 'alex', 10001));
    expect(error.fields.amount).toBe('That is more than can be settled between them. The most that can be recorded is 100.00');
  });

  it('refuses a payment from someone who owes nothing, naming them', () => {
    const error = failure(() => attempt(spec, 'alex', 'rahul', 100));
    expect(error.fields).toEqual({ paidById: 'Alex doesn’t owe anything in this group, so there is nothing to settle' });
  });

  it('refuses a payment to someone who is owed nothing', () => {
    const error = failure(() => attempt(spec, 'rahul', 'aman', 100));
    expect(error.fields).toEqual({ paidToId: 'Aman isn’t owed anything in this group, so there is nothing to settle' });
  });

  it('refuses everything once the group is settled', () => {
    failure(() => attempt(net({ alex: 0, rahul: 0 }), 'rahul', 'alex', 1));
  });
});

// ---- the rule and the settlement plan must agree ---------------------------------------------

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
const random = makeRandom(20261203);
const int = (low, high) => low + Math.floor(random() * (high - low + 1));

function randomBalances(count) {
  const ids = Array.from({ length: count }, (_, i) => `u${i}`);
  const expenses = Array.from({ length: int(1, 8) }, () => {
    const payer = ids[int(0, count - 1)];
    const people = ids.filter(() => random() < 0.6);
    const chosen = people.length > 0 ? people : [payer];
    const amount = int(1, 30000);
    return { paidById: payer, amount, splits: computeSplits({ total: amount, splitType: 'EQUAL', participants: chosen.map((userId) => ({ userId })) }) };
  });
  return { ids, balances: computeNetBalances({ memberIds: ids, expenses }) };
}

describe('property tests', () => {
  it('every suggested payment passes the check, one after another (800 groups)', () => {
    for (let run = 0; run < 800; run += 1) {
      const { ids, balances } = randomBalances(int(2, 8));
      const current = new Map(balances);
      for (const t of simplifyDebts(balances, ids)) {
        expect(() => checkSettlement({ net: current, paidById: t.from, paidToId: t.to, amount: t.amount, nameOf })).not.toThrow();
        current.set(t.from, current.get(t.from) + t.amount);
        current.set(t.to, current.get(t.to) - t.amount);
      }
      for (const value of current.values()) expect(value).toBe(0);
    }
  });

  it('a payment up to the limit never flips anyone across zero, and one paisa more is always refused (1,500 cases)', () => {
    for (let run = 0; run < 1500; run += 1) {
      const { ids, balances } = randomBalances(int(2, 8));
      const payer = ids.find((id) => balances.get(id) < 0);
      const payee = ids.find((id) => balances.get(id) > 0);
      if (!payer || !payee) continue;

      const limit = settlementLimit(balances, payer, payee);
      const amount = int(1, limit);
      expect(() => checkSettlement({ net: balances, paidById: payer, paidToId: payee, amount, nameOf })).not.toThrow();

      const after = new Map(balances);
      after.set(payer, after.get(payer) + amount);
      after.set(payee, after.get(payee) - amount);
      expect(after.get(payer)).toBeLessThanOrEqual(0); // still owes (or square), never owed
      expect(after.get(payee)).toBeGreaterThanOrEqual(0); // still owed (or square), never owing
      expect([...after.values()].reduce((a, b) => a + b, 0)).toBe(0);

      expect(() => checkSettlement({ net: balances, paidById: payer, paidToId: payee, amount: limit + 1, nameOf })).toThrow(SettlementError);
    }
  });

  it('nobody can pay someone in the wrong direction (1,000 cases)', () => {
    for (let run = 0; run < 1000; run += 1) {
      const { ids, balances } = randomBalances(int(2, 8));
      const payer = ids.find((id) => balances.get(id) > 0); // someone who is OWED money cannot be the payer
      const payee = ids.find((id) => id !== payer);
      if (!payer) continue;
      expect(() => checkSettlement({ net: balances, paidById: payer, paidToId: payee, amount: 1, nameOf })).toThrow(SettlementError);
    }
  });
});