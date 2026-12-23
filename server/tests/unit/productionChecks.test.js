import { describe, it, expect } from 'vitest';
import { findProductionProblems, trustProxySetting } from '../../src/config/productionChecks.js';

const GOOD_SECRET = 'q8Zr3vLk0pXw7nTb2YcJ5hMd9AeUfGs1RiOa4VxBt6WyNj';
const good = (over = {}) => ({ NODE_ENV: 'production', CLIENT_URL: 'https://splitmate.example.com', JWT_SECRET: GOOD_SECRET, DATABASE_URL: 'postgres://u:p@db.example.com/splitmate', ...over });

describe('production safety checks', () => {
  it('say nothing about development or test setups', () => {
    for (const NODE_ENV of ['development', 'test']) {
      expect(findProductionProblems(good({ NODE_ENV, JWT_SECRET: 'x'.repeat(32), CLIENT_URL: 'http://localhost:5173' }))).toEqual([]);
    }
  });

  it('accept a proper production setup', () => {
    expect(findProductionProblems(good())).toEqual([]);
  });

  it('refuse a secret with too few different characters', () => {
    expect(findProductionProblems(good({ JWT_SECRET: 'a'.repeat(64) }))[0]).toMatch(/not random enough/);
    expect(findProductionProblems(good({ JWT_SECRET: 'abcabcabc'.repeat(8) }))[0]).toMatch(/not random enough/);
    expect(findProductionProblems(good({ JWT_SECRET: 'q8Zr3vLk0pX'.repeat(5) }))).toEqual(['JWT_SECRET is not random enough. Use 64 random characters.']);
  });

  it('refuse a secret that looks like a placeholder, in any letter case', () => {
    for (const word of ['changeme', 'ChangeMe', 'SECRET', 'password', 'example', 'replace', 'your-secret', 'your_key', 'placeholder', 'default']) {
      const secret = `q8Zr3vLk0pXw7nTb2YcJ5hMd9A${word}fGs1RiOa4VxBt6WyNj`;
      expect(findProductionProblems(good({ JWT_SECRET: secret })).join(' '), word).toMatch(/placeholder/);
    }
  });

  it('refuse a site address that is not https, is not an address, or points at this computer', () => {
    expect(findProductionProblems(good({ CLIENT_URL: 'http://splitmate.example.com' }))).toEqual(['CLIENT_URL must start with https:// in production.']);
    expect(findProductionProblems(good({ CLIENT_URL: 'not a url' }))).toEqual(['CLIENT_URL is not a valid address.']);
    const local = findProductionProblems(good({ CLIENT_URL: 'https://localhost:5173' }));
    expect(local).toEqual(['CLIENT_URL points at this computer, not at your site.']);
    expect(findProductionProblems(good({ CLIENT_URL: 'https://127.0.0.1' }))).toHaveLength(1);
  });

  it('report every problem at once, so they can all be fixed in one go', () => {
    const problems = findProductionProblems(good({ JWT_SECRET: 'changeme'.repeat(8), CLIENT_URL: 'http://localhost:5173' }));
    expect(problems).toHaveLength(4);
  });
});

describe('the proxy setting', () => {
  it('trusts nothing in development and one proxy in production, unless told otherwise', () => {
    expect(trustProxySetting({ NODE_ENV: 'development' })).toBe(false);
    expect(trustProxySetting({ NODE_ENV: 'test' })).toBe(false);
    expect(trustProxySetting({ NODE_ENV: 'production' })).toBe(1);
    expect(trustProxySetting({ NODE_ENV: 'production', TRUST_PROXY: 2 })).toBe(2);
    expect(trustProxySetting({ NODE_ENV: 'production', TRUST_PROXY: 0 })).toBe(false);
    expect(trustProxySetting({ NODE_ENV: 'development', TRUST_PROXY: 1 })).toBe(1);
  });
});