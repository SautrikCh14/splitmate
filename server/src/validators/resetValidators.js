import { z } from 'zod';
import { newPassword } from './profileValidators.js';

const INVALID_LINK = 'This reset link is invalid or has expired';

export const forgotPasswordSchema = z.strictObject({
  email: z.string('Enter your email').trim().toLowerCase().email('Enter a valid email address'),
});

export const resetPasswordSchema = z.strictObject({
  token: z.string(INVALID_LINK).regex(/^[a-f0-9]{64}$/, INVALID_LINK),
  password: newPassword,
});