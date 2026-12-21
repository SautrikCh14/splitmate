import { describe, it, expect } from 'vitest';
import { RESET_TTL_MS, buildResetLink, expiryFrom, generateToken, hashToken, isResetEnabled, looksLikeToken } from '../../src/utils/resetToken.js';

describe('reset tokens', () => {
  it('are 64 hex characters, and different every time (500 generated)', () => {
    const tokens = new Set(Array.from({ length: 500 }, () => generateToken()));
    expect(tokens.size).toBe(500);
    for (const token of tokens) expect(looksLikeToken(token)).toBe(true);
  });

  it('are stored as a hash that is not the token, is always the same for the same token, and differs between tokens', () => {
    const token = generateToken();
    const hash = hashToken(token);
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
    expect(hash).not.toBe(token);
    expect(hashToken(token)).toBe(hash);
    expect(hashToken(generateToken())).not.toBe(hash);
    expect(hashToken('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });

  it('recognises what a real token looks like, and nothing else', () => {
    expect(looksLikeToken('a'.repeat(64))).toBe(true);
    for (const value of ['a'.repeat(63), 'a'.repeat(65), 'A'.repeat(64), 'g'.repeat(64), '', null, undefined, 5, `${'a'.repeat(63)} `]) {
      expect(looksLikeToken(value), String(value)).toBe(false);
    }
  });

  it('expire thirty minutes after they are made', () => {
    const now = new Date('2026-12-10T10:00:00Z');
    expect(RESET_TTL_MS).toBe(1_800_000);
    expect(expiryFrom(now).toISOString()).toBe('2026-12-10T10:30:00.000Z');
  });

  it('make a link to the reset page, with or without a trailing slash on the address', () => {
    expect(buildResetLink('http://localhost:5173', 'tok')).toBe('http://localhost:5173/reset-password?token=tok');
    expect(buildResetLink('http://localhost:5173///', 'tok')).toBe('http://localhost:5173/reset-password?token=tok');
  });

  it('are switched off in production and nowhere else', () => {
    expect(isResetEnabled('production')).toBe(false);
    for (const env of ['development', 'test', undefined, '']) expect(isResetEnabled(env)).toBe(true);
  });
});