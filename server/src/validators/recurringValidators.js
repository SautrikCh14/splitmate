import { z } from 'zod';
import { isoDate } from './expenseValidators.js';

export const RECURRING_FREQUENCIES = ['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'];
const CATEGORIES = ['FOOD', 'TRAVEL', 'SHOPPING', 'ENTERTAINMENT', 'ACCOMMODATION', 'GROCERIES', 'UTILITIES', 'OTHER'];
const SPLIT_TYPES = ['EQUAL', 'EXACT', 'PERCENTAGE', 'SHARES'];
const AMOUNT_MESSAGE = 'Enter an amount between 0.01 and 10000000.00';

const participant = z.strictObject({
  userId: z.string('Choose who to split with').min(1, 'Choose who to split with'),
  value: z.number().int().optional(),
});

const shared = {
  description: z.string('Enter a description').trim().min(1, 'Enter a description').max(100, 'Description is too long (100 characters maximum)'),
  amount: z.number('Enter an amount').int(AMOUNT_MESSAGE).min(1, AMOUNT_MESSAGE).max(1_000_000_000, AMOUNT_MESSAGE),
  paidById: z.string('Choose who pays').min(1, 'Choose who pays'),
  category: z.enum(CATEGORIES, 'Choose a category').default('OTHER'),
  splitType: z.enum(SPLIT_TYPES, 'Choose a split method'),
  participants: z.array(participant, 'Choose who to split with').min(1, 'Choose who to split with').max(100, 'Choose at most 100 people'),
  frequency: z.enum(RECURRING_FREQUENCIES, 'Choose how often it repeats'),
  endDate: isoDate.nullable().optional(),
};

const endAfterStart = (first) => (data) => !data.endDate || data.endDate >= data[first];

export const createRecurringSchema = z
  .strictObject({ groupId: z.string('Choose a group').min(1, 'Choose a group'), ...shared, startDate: isoDate })
  .refine(endAfterStart('startDate'), { path: ['endDate'], message: 'The end date must not be before the first date' });

export const updateRecurringSchema = z
  .strictObject({ ...shared, nextDueDate: isoDate })
  .refine(endAfterStart('nextDueDate'), { path: ['endDate'], message: 'The end date must not be before the next date' });