import { z } from 'zod';
import { isoDate } from './expenseValidators.js';

export const PAYMENT_METHODS = ['CASH', 'UPI', 'BANK_TRANSFER', 'OTHER'];

const AMOUNT_MESSAGE = 'Enter an amount between 0.01 and 10000000.00';

export const createSettlementSchema = z
  .object({
    groupId: z.string('Choose a group').min(1, 'Choose a group'),
    paidById: z.string('Choose who paid').min(1, 'Choose who paid'),
    paidToId: z.string('Choose who was paid').min(1, 'Choose who was paid'),
    amount: z.number('Enter an amount').int(AMOUNT_MESSAGE).min(1, AMOUNT_MESSAGE).max(1_000_000_000, AMOUNT_MESSAGE),
    paymentMethod: z.enum(PAYMENT_METHODS, 'Choose a payment method').default('CASH'),
    date: isoDate,
    notes: z
      .string('Notes must be text')
      .trim()
      .max(300, 'Notes are too long (300 characters maximum)')
      .transform((value) => (value === '' ? null : value))
      .nullable()
      .optional(),
  })
  .refine((data) => data.paidById !== data.paidToId, {
    path: ['paidToId'],
    message: 'A payment must go from one person to another',
  });

export const listSettlementsSchema = z
  .object({
    page: z.coerce.number().int().min(1, 'Page must be 1 or more').default(1),
    pageSize: z.coerce.number().int().min(1).max(100, 'Page size can be at most 100').default(20),
    groupId: z.string().optional(),
    status: z.enum(['COMPLETED', 'VOIDED'], 'Status must be COMPLETED or VOIDED').optional(),
    from: isoDate.optional(),
    to: isoDate.optional(),
  })
  .refine((query) => !query.from || !query.to || query.from <= query.to, {
    path: ['to'],
    message: 'The end date must not be before the start date',
  });