import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

export const COOKIE_NAME = 'splitmate_token';

const DAY_MS = 24 * 60 * 60 * 1000;
const REMEMBER_DAYS = 30;

export function buildCookieOptions(nodeEnv) {
  return { httpOnly: true, sameSite: 'lax', secure: nodeEnv === 'production', path: '/' };
}

const cookieOptions = buildCookieOptions(env.NODE_ENV);

export function setAuthCookie(res, subject, remember) {
  const { userId, tokenVersion = 0 } = typeof subject === 'string' ? { userId: subject } : subject;

  const token = jwt.sign({ tv: tokenVersion, rem: Boolean(remember) }, env.JWT_SECRET, {
    subject: userId,
    algorithm: 'HS256',
    expiresIn: remember ? `${REMEMBER_DAYS}d` : '1d',
  });

  res.cookie(COOKIE_NAME, token, remember ? { ...cookieOptions, maxAge: REMEMBER_DAYS * DAY_MS } : cookieOptions);
}

export function clearAuthCookie(res) {
  res.clearCookie(COOKIE_NAME, cookieOptions);
}

export function readSessionFromToken(token) {
  try {
    const payload = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] });
    if (typeof payload.sub !== 'string') return null;
    return {
      userId: payload.sub,
      tokenVersion: Number.isInteger(payload.tv) ? payload.tv : 0,
      remember: payload.rem === true,
    };
  } catch {
    return null;
  }
}

export function readUserIdFromToken(token) {
  return readSessionFromToken(token)?.userId ?? null;
}