
import { formatMinorUnits } from './splitMath.js';

export class SettlementError extends Error {
  constructor(message, fields) {
    super(message);
    this.name = 'SettlementError';
    this.fields = fields;
  }
}

// net maps 
export const owedBy = (net, userId) => Math.max(0, -(net.get(userId) ?? 0));
export const owedTo = (net, userId) => Math.max(0, net.get(userId) ?? 0);


export function settlementLimit(net, paidById, paidToId) {
  return Math.min(owedBy(net, paidById), owedTo(net, paidToId));
}

// Throws a SettlementError (with a message for the right field) unless the payment is allowed.
// Returns the limit when it is.
export function checkSettlement({ net, paidById, paidToId, amount, nameOf }) {
  if (owedBy(net, paidById) === 0) {
    const message = `${nameOf(paidById)} doesn’t owe anything in this group, so there is nothing to settle`;
    throw new SettlementError(message, { paidById: message });
  }
  if (owedTo(net, paidToId) === 0) {
    const message = `${nameOf(paidToId)} isn’t owed anything in this group, so there is nothing to settle`;
    throw new SettlementError(message, { paidToId: message });
  }

  const limit = settlementLimit(net, paidById, paidToId);
  if (amount > limit) {
    const message = `That is more than can be settled between them. The most that can be recorded is ${formatMinorUnits(limit)}`;
    throw new SettlementError(message, { amount: message });
  }
  return limit;
}