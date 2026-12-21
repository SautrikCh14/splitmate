import { z } from 'zod';

export const SUPPORTED_CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD', 'AUD', 'CAD'];

export const newPassword = z
  .string('Enter a new password')
  .min(8, 'Use at least 8 characters')
  .refine((value) => Buffer.byteLength(value, 'utf8') <= 72, 'Password is too long (72 bytes maximum)')
  .regex(/[A-Za-z]/, 'Include at least one letter')
  .regex(/\d/, 'Include at least one number');

export const updateProfileSchema = z.strictObject({
  name: z.string('Enter your name').trim().min(1, 'Enter your name').max(60, 'Name is too long (60 characters maximum)'),
  preferredCurrency: z.enum(SUPPORTED_CURRENCIES, 'Choose a currency'),
});

export const changePasswordSchema = z
  .strictObject({
    currentPassword: z.string('Enter your current password').min(1, 'Enter your current password'),
    newPassword,
  })
  .refine((data) => data.newPassword !== data.currentPassword, {
    path: ['newPassword'],
    message: 'Choose a password different from your current one',
  });

export const deleteAccountSchema = z.strictObject({
  password: z.string('Enter your password').min(1, 'Enter your password'),
});