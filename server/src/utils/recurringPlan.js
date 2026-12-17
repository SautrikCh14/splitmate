import { computeSplits, SplitError } from './splitMath.js';

export function orderByJoin(participants, memberIds) {
  const rank = new Map(memberIds.map((userId, index) => [userId, index]));
  return [...participants].sort((a, b) => rank.get(a.userId) - rank.get(b.userId));
}

export function planSplits({ memberIds, paidById, participants, amount, splitType }) {
  const errors = {};
  if (!memberIds.includes(paidById)) errors.paidById = 'The person who pays must be a member of the group';
  if (participants.some((person) => !memberIds.includes(person.userId))) {
    errors.participants = 'Everyone in the split must be a member of the group';
  }
  if (Object.keys(errors).length > 0) return { errors };

  try {
    return { splits: computeSplits({ total: amount, splitType, participants: orderByJoin(participants, memberIds) }) };
  } catch (error) {
    if (error instanceof SplitError) return { errors: error.fields };
    throw error;
  }
}

export function planGeneration({ memberIds, createdById, paidById, participants, amount, splitType }) {
  if (!memberIds.includes(createdById)) return { reason: 'The person who set this up has left the group' };
  const plan = planSplits({ memberIds, paidById, participants, amount, splitType });
  if (plan.errors) return { reason: Object.values(plan.errors)[0] };
  return { splits: plan.splits };
}