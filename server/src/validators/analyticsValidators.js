import { z } from 'zod';
import { isoDate } from './expenseValidators.js';

export const analyticsQuerySchema = z
  .object({
    groupId: z.string().optional(),
    currency: z.string().regex(/^[A-Z]{3}$/, 'Currency must be a three-letter code such as INR').optional(),
    from: isoDate.optional(),
    to: isoDate.optional(),
  })
  .refine((query) => !query.from || !query.to || query.from <= query.to, {
    path: ['to'],
    message: 'The end date must not be before the start date',
  });