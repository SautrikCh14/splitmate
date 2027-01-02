import { createHash, randomBytes } from 'node:crypto';

export const RESET_TTL_MS = 30 * 60 * 1000;

export function generateToken() {
  return randomBytes(32).toString('hex');
}

export function hashToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

export function looksLikeToken(value) {
  return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
}

export function expiryFrom(now) {
  return new Date(now.getTime() + RESET_TTL_MS);
}

export function buildResetLink(baseUrl, token) {
  return `${baseUrl.replace(/\/+$/, '')}/reset-password?token=${token}`;
}

// In production, reset needs an email service
export function isResetEnabled(nodeEnv, env = process.env) {
  return nodeEnv !== 'production' || Boolean(env.RESEND_API_KEY && env.EMAIL_FROM);
}