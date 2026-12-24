import { describe, it, expect, vi } from 'vitest';
import jwt from 'jsonwebtoken';

const SECRET = 'q8Zr3vLk0pXw7nTb2YcJ5hMd9AeUfGs1RiOa4VxBt6WyNj';

vi.mock('../../src/config/env.js', () => ({
  env: { JWT_SECRET: 'q8Zr3vLk0pXw7nTb2YcJ5hMd9AeUfGs1RiOa4VxBt6WyNj', NODE_ENV: 'test' },
}));

const { COOKIE_NAME, buildCookieOptions, clearAuthCookie, readSessionFromToken, readUserIdFromToken, setAuthCookie } = await import('../../src/utils/authCookie.js');

function fakeRes() {
  const calls = { cookie: [], clear: [] };
  return { calls, cookie: (...args) => calls.cookie.push(args), clearCookie: (...args) => calls.clear.push(args) };
}

function issue(subject, remember) {
  const res = fakeRes();
  setAuthCookie(res, subject, remember);
  const [name, token, options] = res.calls.cookie[0];
  return { name, token, options, claims: jwt.verify(token, SECRET) };
}

const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');

describe('the login cookie settings', () => {
  it('cannot be read by scripts, is not sent on cross-site posts, and is https-only in production', () => {
    expect(buildCookieOptions('production')).toEqual({ httpOnly: true, sameSite: 'lax', secure: true, path: '/' });
    for (const mode of ['development', 'test']) expect(buildCookieOptions(mode)).toEqual({ httpOnly: true, sameSite: 'lax', secure: false, path: '/' });
  });
});

describe('issuing the cookie', () => {
  it('puts who it is, which session number, and whether to remember, inside the signed token', () => {
    const { name, claims } = issue({ userId: 'u1', tokenVersion: 4 }, true);
    expect(name).toBe(COOKIE_NAME);
    expect(claims).toMatchObject({ sub: 'u1', tv: 4, rem: true });
  });

  it('lasts a day and ends with the browser, unless remember me is on', () => {
    const session = issue({ userId: 'u1', tokenVersion: 0 }, false);
    expect(session.claims.exp - session.claims.iat).toBe(24 * 60 * 60);
    expect(session.options).not.toHaveProperty('maxAge');
    expect(session.claims.rem).toBe(false);

    const remembered = issue({ userId: 'u1', tokenVersion: 0 }, true);
    expect(remembered.claims.exp - remembered.claims.iat).toBe(30 * 24 * 60 * 60);
    expect(remembered.options.maxAge).toBe(30 * 24 * 60 * 60 * 1000);
    expect(remembered.options).toMatchObject({ httpOnly: true, sameSite: 'lax', path: '/' });
  });

  it('still accepts just a user id, as older code did, with session number 0', () => {
    expect(issue('u1', false).claims).toMatchObject({ sub: 'u1', tv: 0 });
  });

  it('is cleared with the same settings it was set with', () => {
    const res = fakeRes();
    clearAuthCookie(res);
    expect(res.calls.clear[0][0]).toBe(COOKIE_NAME);
    expect(res.calls.clear[0][1]).toMatchObject({ httpOnly: true, sameSite: 'lax', path: '/' });
  });
});

describe('reading the cookie', () => {
  it('gives back what was put in', () => {
    const { token } = issue({ userId: 'u1', tokenVersion: 7 }, true);
    expect(readSessionFromToken(token)).toEqual({ userId: 'u1', tokenVersion: 7, remember: true });
    expect(readUserIdFromToken(token)).toBe('u1');
  });

  it('treats a token without a session number, such as one from before this feature, as number 0', () => {
    const old = jwt.sign({}, SECRET, { subject: 'u1', algorithm: 'HS256', expiresIn: '1d' });
    expect(readSessionFromToken(old)).toEqual({ userId: 'u1', tokenVersion: 0, remember: false });
  });

  it('refuses a token signed with another secret, an expired one, an unsigned one, garbage, and one with no user', () => {
    const forged = jwt.sign({ tv: 0 }, 'another-secret-another-secret-another', { subject: 'u1', algorithm: 'HS256' });
    const expired = jwt.sign({ tv: 0 }, SECRET, { subject: 'u1', algorithm: 'HS256', expiresIn: -10 });
    const unsigned = `${encode({ alg: 'none', typ: 'JWT' })}.${encode({ sub: 'u1', tv: 0 })}.`;
    const wrongAlgorithm = jwt.sign({ tv: 0 }, SECRET, { subject: 'u1', algorithm: 'HS512' });
    const noUser = jwt.sign({ tv: 0 }, SECRET, { algorithm: 'HS256' });
    for (const token of [forged, expired, unsigned, wrongAlgorithm, noUser, 'garbage', 'a.b.c', '']) {
      expect(readSessionFromToken(token), token.slice(0, 20)).toBeNull();
      expect(readUserIdFromToken(token)).toBeNull();
    }
  });

  it('ignores a session number that is not a whole number', () => {
    for (const tv of ['5', 1.5, null, true]) {
      const token = jwt.sign({ tv }, SECRET, { subject: 'u1', algorithm: 'HS256' });
      expect(readSessionFromToken(token).tokenVersion, String(tv)).toBe(0);
    }
  });
});