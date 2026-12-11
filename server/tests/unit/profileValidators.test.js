import { describe, it, expect } from 'vitest';
import { changePasswordSchema, deleteAccountSchema, SUPPORTED_CURRENCIES, updateProfileSchema } from '../../src/validators/profileValidators.js';

const messages = (result) => result.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`);

describe('profile update', () => {
  it('accepts a name and a supported currency, trimming the name', () => {
    const result = updateProfileSchema.safeParse({ name: '  Alex Sharma  ', preferredCurrency: 'USD' });
    expect(result.success).toBe(true);
    expect(result.data).toEqual({ name: 'Alex Sharma', preferredCurrency: 'USD' });
  });

  it('accepts every supported currency and nothing else', () => {
    for (const preferredCurrency of SUPPORTED_CURRENCIES) expect(updateProfileSchema.safeParse({ name: 'A', preferredCurrency }).success).toBe(true);
    for (const preferredCurrency of ['inr', 'RUPEES', 'XYZ', '', null]) {
      expect(updateProfileSchema.safeParse({ name: 'A', preferredCurrency }).success, String(preferredCurrency)).toBe(false);
    }
  });

  it('refuses a blank or over-long name, and any extra field such as an email', () => {
    expect(updateProfileSchema.safeParse({ name: '   ', preferredCurrency: 'INR' }).success).toBe(false);
    expect(updateProfileSchema.safeParse({ name: 'x'.repeat(61), preferredCurrency: 'INR' }).success).toBe(false);
    expect(updateProfileSchema.safeParse({ name: 'x'.repeat(60), preferredCurrency: 'INR' }).success).toBe(true);
    expect(updateProfileSchema.safeParse({ name: 'A', preferredCurrency: 'INR', email: 'new@example.com' }).success).toBe(false);
    expect(updateProfileSchema.safeParse({ preferredCurrency: 'INR' }).success).toBe(false);
  });
});

describe('password change', () => {
  const change = (override) => changePasswordSchema.safeParse({ currentPassword: 'OldPassw0rd', newPassword: 'NewPassw0rd', ...override });

  it('accepts a good new password', () => {
    expect(change({}).success).toBe(true);
  });

  it('enforces length, letters and numbers', () => {
    expect(messages(change({ newPassword: 'Ab1' }))).toContain('newPassword: Use at least 8 characters');
    expect(messages(change({ newPassword: '12345678' }))).toContain('newPassword: Include at least one letter');
    expect(messages(change({ newPassword: 'abcdefgh' }))).toContain('newPassword: Include at least one number');
  });

  it('counts bytes, not characters, because only the first 72 bytes are ever used', () => {
    expect(change({ newPassword: `a1${'x'.repeat(70)}` }).success).toBe(true);
    expect(change({ newPassword: `a1${'x'.repeat(71)}` }).success).toBe(false);
    expect(change({ newPassword: `a1${'é'.repeat(36)}` }).success).toBe(false);
  });

  it('refuses reusing the current password, and extra fields', () => {
    expect(messages(change({ newPassword: 'OldPassw0rd' }))).toContain('newPassword: Choose a password different from your current one');
    expect(change({ extra: true }).success).toBe(false);
    expect(change({ currentPassword: '' }).success).toBe(false);
  });
});

describe('account deletion', () => {
  it('needs the password and nothing else', () => {
    expect(deleteAccountSchema.safeParse({ password: 'x' }).success).toBe(true);
    expect(deleteAccountSchema.safeParse({ password: '' }).success).toBe(false);
    expect(deleteAccountSchema.safeParse({}).success).toBe(false);
    expect(deleteAccountSchema.safeParse({ password: 'x', confirm: true }).success).toBe(false);
  });
});