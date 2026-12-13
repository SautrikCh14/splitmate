import { z } from 'zod';
import { isoDate } from './expenseValidators.js';

export const exportQuerySchema = z
  .object({
    groupId: z.string().optional(),
    from: isoDate.optional(),
    to: isoDate.optional(),
  })
  .refine((query) => !query.from || !query.to || query.from <= query.to, {
    path: ['to'],
    message: 'The end date must not be before the start date',
  });