// Who owes what inside one group, in whole minor units (paise). Nothing here uses floating point.
// A positive balance means the group owes that person; a negative one means they owe the group.

const MAX_EXACT_PEOPLE = 16; // above this, the exact search is skipped and a fast method is used

function checkAmount(value, what) {
  if (!Number.isSafeInteger(value)) throw new Error(`${what} must be a whole number of paise`);
}

// Net balance of every person: what they paid, minus what they owe, adjusted by payments made
// between members. Cancelled ("voided") payments are ignored.
export function computeNetBalances({ memberIds = [], expenses = [], settlements = [] }) {
  const net = new Map(memberIds.map((id) => [id, 0]));
  const add = (userId, amount) => net.set(userId, (net.get(userId) ?? 0) + amount);

  for (const expense of expenses) {
    checkAmount(expense.amount, 'An expense amount');
    add(expense.paidById, expense.amount);
    for (const split of expense.splits) {
      checkAmount(split.amount, 'A split amount');
      add(split.userId, -split.amount);
    }
  }

  for (const settlement of settlements) {
    if (settlement.status === 'VOIDED') continue;
    checkAmount(settlement.amount, 'A payment amount');
    add(settlement.paidById, settlement.amount); // whoever paid is owed less, or owes less
    add(settlement.paidToId, -settlement.amount);
  }
  return net;
}

// Every expense and payment moves money from one person to another, so a group's balances must
// always add up to exactly zero. If they do not, the stored data is inconsistent.
export function assertBalanced(net) {
  let sum = 0;
  for (const value of net.values()) sum += value;
  if (sum !== 0) throw new Error(`Balances add up to ${sum} instead of 0, so some data is inconsistent`);
}

// Who owes whom, pair by pair. Each pair of people appears at most once, netted in one direction:
// if Alex owes Rahul 500 and Rahul owes Alex 200, the result is "Alex owes Rahul 300".
export function computePairwiseDebts({ expenses = [], settlements = [] }) {
  const signed = new Map(); // "low|high" -> amount the lower id owes the higher id (negative: the reverse)
  const addDebt = (debtorId, creditorId, amount) => {
    if (debtorId === creditorId || amount === 0) return;
    const lowFirst = debtorId < creditorId;
    const key = lowFirst ? `${debtorId}\u0000${creditorId}` : `${creditorId}\u0000${debtorId}`;
    signed.set(key, (signed.get(key) ?? 0) + (lowFirst ? amount : -amount));
  };

  for (const expense of expenses) {
    for (const split of expense.splits) addDebt(split.userId, expense.paidById, split.amount);
  }
  for (const settlement of settlements) {
    if (settlement.status === 'VOIDED') continue;
    // Paying a debt is the same as the other person now owing you that much.
    addDebt(settlement.paidToId, settlement.paidById, settlement.amount);
  }

  const debts = [];
  for (const [key, amount] of signed) {
    if (amount === 0) continue;
    const [low, high] = key.split('\u0000');
    debts.push(amount > 0 ? { debtorId: low, creditorId: high, amount } : { debtorId: high, creditorId: low, amount: -amount });
  }
  return debts.sort((a, b) => (a.creditorId < b.creditorId ? -1 : a.creditorId > b.creditorId ? 1 : a.debtorId < b.debtorId ? -1 : 1));
}

// Splits the pair list into "people who owe you" and "people you owe".
export function debtsForUser(debts, userId) {
  return {
    owedToYou: debts.filter((d) => d.creditorId === userId).map((d) => ({ userId: d.debtorId, amount: d.amount })),
    youOwe: debts.filter((d) => d.debtorId === userId).map((d) => ({ userId: d.creditorId, amount: d.amount })),
  };
}

// Greedy: the person who owes most pays the person who is owed most, over and over.
function settleGreedily(entries) {
  const creditors = entries.filter((e) => e.value > 0).map((e) => ({ ...e }));
  const debtors = entries.filter((e) => e.value < 0).map((e) => ({ ...e, value: -e.value }));
  const largestFirst = (a, b) => b.value - a.value || a.rank - b.rank;
  const transfers = [];

  while (creditors.length > 0 && debtors.length > 0) {
    creditors.sort(largestFirst);
    debtors.sort(largestFirst);
    const creditor = creditors[0];
    const debtor = debtors[0];
    const amount = Math.min(creditor.value, debtor.value);
    transfers.push({ from: debtor.id, to: creditor.id, amount });
    creditor.value -= amount;
    debtor.value -= amount;
    if (creditor.value === 0) creditors.shift();
    if (debtor.value === 0) debtors.shift();
  }
  return transfers;
}

// The fewest payments that settle everyone. A group of k people whose balances add up to zero can
// always be settled with k - 1 payments, so the best plan splits the people into as many separate
// zero-sum clusters as possible. For groups up to 16 people with a balance, that split is found
// exactly (a search over subsets), so the answer is the true minimum. Larger groups use a fast
// greedy plan that is never worse than k - 1 payments.
// `order` lists people in priority order (the group's join order) and breaks every tie.
export function simplifyDebts(net, order = []) {
  assertBalanced(net);

  const ids = [...new Set([...order.filter((id) => net.has(id)), ...[...net.keys()].sort()])];
  const rank = new Map(ids.map((id, index) => [id, index]));
  const people = ids.filter((id) => net.get(id) !== 0).map((id) => ({ id, value: net.get(id), rank: rank.get(id) }));

  let transfers = [];

  if (people.length <= MAX_EXACT_PEOPLE) {
    const count = people.length;
    const size = 1 << count;
    const sums = new Float64Array(size);
    for (let mask = 1; mask < size; mask += 1) {
      const lowBit = mask & -mask;
      sums[mask] = sums[mask ^ lowBit] + people[31 - Math.clz32(lowBit)].value;
    }

    // best[mask] = the most zero-sum clusters that people in `mask` can be cut into
    const best = new Int8Array(size);
    const lastPicked = new Int8Array(size);
    for (let mask = 1; mask < size; mask += 1) {
      let top = -1;
      let pick = -1;
      for (let i = 0; i < count; i += 1) {
        if ((mask & (1 << i)) !== 0 && best[mask ^ (1 << i)] > top) {
          top = best[mask ^ (1 << i)];
          pick = i;
        }
      }
      best[mask] = top + (sums[mask] === 0 ? 1 : 0);
      lastPicked[mask] = pick;
    }

    // Walk back from everyone, closing a cluster each time the remaining people add up to zero.
    const clusters = [];
    let current = [];
    for (let mask = size - 1; mask > 0; ) {
      const i = lastPicked[mask];
      current.push(people[i]);
      mask ^= 1 << i;
      if (sums[mask] === 0) {
        clusters.push(current);
        current = [];
      }
    }
    for (const cluster of clusters) transfers.push(...settleGreedily(cluster));
  } else {
    transfers = settleGreedily(people);
  }

  return transfers.sort((a, b) => rank.get(a.to) - rank.get(b.to) || rank.get(a.from) - rank.get(b.from));
}