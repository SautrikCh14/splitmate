import { z } from 'zod';

export const EXPENSE_CATEGORIES = ['FOOD', 'TRAVEL', 'SHOPPING', 'ENTERTAINMENT', 'ACCOMMODATION', 'GROCERIES', 'UTILITIES', 'OTHER'];
export const SPLIT_TYPES = ['EQUAL', 'EXACT', 'PERCENTAGE', 'SHARES'];

// "2026-11-06": it must be a real calendar day (so no 30 February), between the years 2000 and 2100.
export const isoDate = z
  .string('Choose a date')
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose a valid date')
  .refine((value) => {
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
  }, 'Choose a valid date')
  .refine((value) => value >= '2000-01-01' && value <= '2100-12-31', 'Choose a date between 2000 and 2100');

// Values are checked in detail (whole numbers, ranges, totals) by the split calculation,
// so each person gets a precise message. Here we only require the right shape.
const participant = z.object({ userId: z.string('Choose who to split with').min(1), value: z.unknown().optional() });

const expenseFields = {
  description: z
    .string('Enter a description')
    .trim()
    .min(1, 'Enter a description')
    .max(100, 'Description is too long (100 characters maximum)'),
  amount: z.number('Enter an amount'),
  paidById: z.string('Choose who paid').min(1, 'Choose who paid'),
  date: isoDate,
  category: z.enum(EXPENSE_CATEGORIES, 'Choose a category').default('OTHER'),
  notes: z
    .string('Notes must be text')
    .trim()
    .max(500, 'Notes are too long (500 characters maximum)')
    .transform((value) => (value === '' ? null : value))
    .nullable()
    .optional(),
  splitType: z.enum(SPLIT_TYPES, 'Choose a split method'),
  participants: z.array(participant, 'Choose who to split with'),
};

export const createExpenseSchema = z.object({
  groupId: z.string('Choose a group').min(1, 'Choose a group'),
  ...expenseFields,
});

// An expense can never move to another group, so groupId is rejected on update.
export const updateExpenseSchema = z.strictObject(expenseFields);

export const listExpensesSchema = z
  .object({
    page: z.coerce.number().int().min(1, 'Page must be 1 or more').default(1),
    pageSize: z.coerce.number().int().min(1).max(100, 'Page size can be at most 100').default(20),
    search: z.string().trim().max(100).optional(),
    groupId: z.string().optional(),
    category: z.enum(EXPENSE_CATEGORIES, 'Choose a valid category').optional(),
    paidById: z.string().optional(),
    from: isoDate.optional(),
    to: isoDate.optional(),
    sortBy: z.enum(['date', 'amount', 'description'], 'Sort by date, amount or description').default('date'),
    order: z.enum(['asc', 'desc'], 'Order must be asc or desc').default('desc'),
  })
  .refine((query) => !query.from || !query.to || query.from <= query.to, {
    path: ['to'],
    message: 'The end date must not be before the start date',
  });