import 'dotenv/config';
import { z } from 'zod';
import { findProductionProblems } from './productionChecks.js';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(5000),
  CLIENT_URL: z.string().url(),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  TRUST_PROXY: z.coerce.number().int().min(0).max(5).optional(),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment variables:');
  console.error(parsed.error.flatten().fieldErrors);
  process.exit(1);
}

const problems = findProductionProblems(parsed.data);

if (problems.length > 0) {
  console.error('Unsafe production configuration:');
  for (const problem of problems) console.error(` - ${problem}`);
  process.exit(1);
}

export const env = parsed.data;