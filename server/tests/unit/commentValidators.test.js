import { describe, it, expect } from 'vitest';
import { commentSchema } from '../../src/validators/commentValidators.js';

describe('comment validation', () => {
  it('accepts text and trims it', () => {
    expect(commentSchema.parse({ content: '  Great dinner!  ' })).toEqual({ content: 'Great dinner!' });
  });

  it('refuses nothing, blank text, and anything but text', () => {
    for (const body of [{}, { content: '' }, { content: '   ' }, { content: 5 }, { content: null }]) {
      expect(commentSchema.safeParse(body).success, JSON.stringify(body)).toBe(false);
    }
  });

  it('allows exactly 1,000 characters and refuses 1,001, counting an emoji as one', () => {
    expect(commentSchema.safeParse({ content: 'x'.repeat(1000) }).success).toBe(true);
    expect(commentSchema.safeParse({ content: 'x'.repeat(1001) }).success).toBe(false);
    expect(commentSchema.safeParse({ content: '😀'.repeat(1000) }).success).toBe(true);
    expect(commentSchema.safeParse({ content: '😀'.repeat(1001) }).success).toBe(false);
  });

  it('refuses extra fields, so nobody can pick another author or time', () => {
    expect(commentSchema.safeParse({ content: 'hi', userId: 'someone', createdAt: '2020-01-01' }).success).toBe(false);
  });
});