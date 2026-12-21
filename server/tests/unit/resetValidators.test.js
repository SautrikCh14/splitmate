import { describe, it, expect } from 'vitest';
import { forgotPasswordSchema, resetPasswordSchema } from '../../src/validators/resetValidators.js';
import { generateToken } from '../../src/utils/resetToken.js';

describe('asking for a reset link', () => {
  it('accepts an email, trimmed and in lower case', () => {
    expect(forgotPasswordSchema.parse({ email: '  Alex@Example.COM ' })).toEqual({ email: 'alex@example.com' });
  });

  it('refuses a missing or malformed email, and extra fields', () => {
    for (const body of [{}, { email: '' }, { email: 'nope' }, { email: 5 }, { email: 'a@b.co', extra: 1 }]) {
      expect(forgotPasswordSchema.safeParse(body).success, JSON.stringify(body)).toBe(false);
    }
  });
});

describe('choosing a new password', () => {
  const valid = () => ({ token: generateToken(), password: 'NewPassw0rd' });

  it('accepts a real-looking token with a good password', () => {
    expect(resetPasswordSchema.safeParse(valid()).success).toBe(true);
  });

  it('refuses anything that cannot be a token, with the same message as an expired one', () => {
    for (const token of ['', 'abc', 'x'.repeat(64), 'A'.repeat(64), null, undefined]) {
      const result = resetPasswordSchema.safeParse({ ...valid(), token });
      expect(result.success, String(token)).toBe(false);
      expect(result.error.issues[0].message).toBe('This reset link is invalid or has expired');
    }
  });

  it('applies the same password rules as everywhere else', () => {
    for (const password of ['short1', 'nonumbershere', '12345678', '', `a1${'x'.repeat(71)}`]) {
      expect(resetPasswordSchema.safeParse({ ...valid(), password }).success, password).toBe(false);
    }
    expect(resetPasswordSchema.safeParse({ ...valid(), password: `a1${'x'.repeat(70)}` }).success).toBe(true);
  });

  it('refuses extra fields', () => {
    expect(resetPasswordSchema.safeParse({ ...valid(), email: 'a@b.co' }).success).toBe(false);
  });
});