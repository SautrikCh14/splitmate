import { z } from 'zod';

export const activityQuerySchema = z.object({
  page: z.coerce.number().int().min(1, 'Page must be 1 or more').default(1),
  pageSize: z.coerce.number().int().min(1).max(50, 'Page size can be at most 50').default(20),
  groupId: z.string().optional(),
});