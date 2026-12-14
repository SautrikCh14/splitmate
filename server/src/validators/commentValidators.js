import { z } from 'zod';

export const commentSchema = z.strictObject({
  content: z.string('Write a comment').trim().min(1, 'Write a comment').max(1000, 'Comments can be up to 1,000 characters'),
});