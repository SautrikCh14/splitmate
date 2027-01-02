import { randomBytes } from 'node:crypto';
import bcrypt from 'bcrypt';
import { OAuth2Client } from 'google-auth-library';
import { prisma } from '../config/db.js';
import { AppError } from '../utils/AppError.js';
import { toPublicUser } from './authService.js';

const client = new OAuth2Client();
const FAILED = 'Google sign-in failed. Please try again.';
const USE_PASSWORD = 'An account with this email already exists. Log in with your password.';

// A password nobody knows. The owner can set one with "Forgot your password?".
const unusableHash = () => bcrypt.hash(randomBytes(32).toString('hex'), 12);

async function readCredential(credential) {
  const audience = process.env.GOOGLE_CLIENT_ID;
  if (!audience) throw new AppError(503, 'Google sign-in is not set up');

  let payload;
  try {
    // Checks Google's signature, the expiry, the issuer and that the token was made for this app
    payload = (await client.verifyIdToken({ idToken: credential, audience })).getPayload();
  } catch {
    throw new AppError(401, FAILED);
  }
  if (!payload?.sub || !payload.email || !payload.email_verified) throw new AppError(401, FAILED);
  return payload;
}

export async function loginWithGoogle(credential) {
  const payload = await readCredential(credential);
  const email = payload.email.trim().toLowerCase();

  let user = await prisma.user.findUnique({ where: { googleId: payload.sub } });

  if (!user) {
    const existing = await prisma.user.findUnique({ where: { email } });

    if (!existing) {
      const name = (payload.name ?? email.split('@')[0]).trim().slice(0, 60);
      user = await prisma.user.create({
        data: { name, email, googleId: payload.sub, passwordHash: await unusableHash(), emailVerifiedAt: new Date() },
      });
    } else {
      // Google only vouches for current ownership of Gmail and Workspace addresses
      const authoritative = email.endsWith('@gmail.com') || Boolean(payload.hd);
      if (!authoritative || existing.googleId || existing.deletedAt) throw new AppError(409, USE_PASSWORD);

      const data = { googleId: payload.sub };
      if (!existing.emailVerifiedAt) {
        // Whoever registered this never proved they own the address, so drop their password
        Object.assign(data, {
          emailVerifiedAt: new Date(),
          passwordHash: await unusableHash(),
          tokenVersion: { increment: 1 },
        });
      }
      user = await prisma.user.update({ where: { id: existing.id }, data });
    }
  }

  if (user.deletedAt) throw new AppError(401, FAILED);
  return { user: toPublicUser(user), tokenVersion: user.tokenVersion };
}
