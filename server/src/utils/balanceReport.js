// Turns a group's ledger (members, expenses, payments) into the figures the screens show.
// No database access in here, so every rule can be tested on its own.
import { assertBalanced, computeNetBalances, computePairwiseDebts, simplifyDebts } from './balanceMath.js';

const FORMER_MEMBER = 'Former member';

// ledger: { id, name, currency, members: [{ userId, name }] in join order, expenses, settlements }
function netOf(ledger) {
  return computeNetBalances({
    memberIds: ledger.members.map((member) => member.userId),
    expenses: ledger.expenses,
    settlements: ledger.settlements,
  });
}

const nameLookup = (ledger) => {
  const names = new Map(ledger.members.map((member) => [member.userId, member.name]));
  return (userId) => names.get(userId) ?? FORMER_MEMBER;
};

// Used by the rules for leaving, removing and deleting. Deliberately does not insist that the
// balances add up, so a rule can still say "no" if the data is odd.
export function userHasBalance(ledger, userId) {
  return (netOf(ledger).get(userId) ?? 0) !== 0;
}

export function groupIsSettled(ledger) {
  return [...netOf(ledger).values()].every((balance) => balance === 0);
}

export function shapeGroupBalances(ledger, myUserId) {
  const net = netOf(ledger);
  assertBalanced(net);
  const nameOf = nameLookup(ledger);

  // `debts` is the detailed pair-by-pair history. The lists people act on ("owes you", "you owe")
  // come from the settlement plan instead, so paying the plan really does clear them.
  const debts = computePairwiseDebts({ expenses: ledger.expenses, settlements: ledger.settlements });
  const plan = simplifyDebts(net, ledger.members.map((member) => member.userId));

  return {
    currency: ledger.currency,
    members: ledger.members.map((member) => ({ userId: member.userId, name: member.name, balance: net.get(member.userId) ?? 0 })),
    myBalance: net.get(myUserId) ?? 0,
    owedToYou: plan.filter((t) => t.to === myUserId).map((t) => ({ userId: t.from, name: nameOf(t.from), amount: t.amount })),
    youOwe: plan.filter((t) => t.from === myUserId).map((t) => ({ userId: t.to, name: nameOf(t.to), amount: t.amount })),
    debts: debts.map((debt) => ({
      debtorId: debt.debtorId,
      debtorName: nameOf(debt.debtorId),
      creditorId: debt.creditorId,
      creditorName: nameOf(debt.creditorId),
      amount: debt.amount,
    })),
    settledUp: [...net.values()].every((balance) => balance === 0),
  };
}

export function shapeSimplifiedSettlements(ledger) {
  const net = netOf(ledger);
  assertBalanced(net);
  const nameOf = nameLookup(ledger);
  const transfers = simplifyDebts(net, ledger.members.map((member) => member.userId));

  return {
    currency: ledger.currency,
    settledUp: transfers.length === 0,
    transfers: transfers.map((t) => ({
      fromId: t.from,
      fromName: nameOf(t.from),
      toId: t.to,
      toName: nameOf(t.to),
      amount: t.amount,
    })),
  };
}

// Everything the dashboard and the Balances page need across all of a person's groups.
// Totals are kept apart by currency, because adding rupees to dollars would be meaningless.
export function shapeUserSummary(ledgers, myUserId) {
  const byCurrency = new Map();
  const groups = [];
  const owedToYou = [];
  const youOwe = [];

  for (const ledger of ledgers) {
    const net = netOf(ledger);
    assertBalanced(net);
    const myBalance = net.get(myUserId) ?? 0;
    const totals = byCurrency.get(ledger.currency) ?? { currency: ledger.currency, youOwe: 0, owedToYou: 0, net: 0, totalGroupExpenses: 0 };

    if (myBalance > 0) totals.owedToYou += myBalance;
    if (myBalance < 0) totals.youOwe += -myBalance;
    totals.net += myBalance;
    totals.totalGroupExpenses += ledger.expenses.reduce((sum, expense) => sum + expense.amount, 0);
    byCurrency.set(ledger.currency, totals);

    groups.push({ groupId: ledger.id, name: ledger.name, currency: ledger.currency, myBalance });

    const nameOf = nameLookup(ledger);
    const plan = simplifyDebts(net, ledger.members.map((member) => member.userId));
    const place = { groupId: ledger.id, groupName: ledger.name, currency: ledger.currency };
    for (const t of plan) {
      if (t.to === myUserId) owedToYou.push({ userId: t.from, name: nameOf(t.from), amount: t.amount, ...place });
      if (t.from === myUserId) youOwe.push({ userId: t.to, name: nameOf(t.to), amount: t.amount, ...place });
    }
  }

  const largestFirst = (a, b) => b.amount - a.amount || a.name.localeCompare(b.name);
  return {
    summaries: [...byCurrency.values()].sort((a, b) => a.currency.localeCompare(b.currency)),
    groups: groups.sort((a, b) => a.name.localeCompare(b.name)),
    owedToYou: owedToYou.sort(largestFirst),
    youOwe: youOwe.sort(largestFirst),
  };
}