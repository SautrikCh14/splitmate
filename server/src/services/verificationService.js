import { prisma } from '../config/db.js';
import { AppError } from '../utils/AppError.js';
import { generateToken, hashToken } from '../utils/resetToken.js';
import { sendVerificationEmail } from './emailService.js';

const TTL_MS = 24 * 60 * 60 * 1000;
const COOLDOWN_MS = 60 * 1000;
const INVALID_LINK = 'This verification link is invalid or has expired';

export async function issueVerification(user, now = new Date()) {
  const token = generateToken();
  await prisma.$transaction([
    prisma.emailVerificationToken.deleteMany({ where: { userId: user.id } }),
    prisma.emailVerificationToken.create({
      data: { userId: user.id, tokenHash: hashToken(token), expiresAt: new Date(now.getTime() + TTL_MS), createdAt: now },
    }),
  ]);
  const base = (process.env.CLIENT_URL ?? 'http://localhost:5173').replace(/\/+$/, '');
  sendVerificationEmail(user.email, `${base}/verify-email?token=${token}`);
}

export async function resendVerification(email, now = new Date()) {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || user.deletedAt || user.emailVerifiedAt) return;

  // At most one email a minute for each account
  const recent = await prisma.emailVerificationToken.findFirst({
    where: { userId: user.id, createdAt: { gt: new Date(now.getTime() - COOLDOWN_MS) } },
  });
  if (!recent) await issueVerification(user, now);
}

export async function verifyEmail(token, now = new Date()) {
  await prisma.$transaction(async (tx) => {
    const record = await tx.emailVerificationToken.findUnique({ where: { tokenHash: hashToken(token) } });
    const user = record && (await tx.user.findUnique({ where: { id: record.userId } }));
    if (!record || record.expiresAt <= now || !user || user.deletedAt) {
      throw new AppError(400, INVALID_LINK, { token: INVALID_LINK });
    }
    await tx.user.update({ where: { id: user.id }, data: { emailVerifiedAt: now } });
    await tx.emailVerificationToken.deleteMany({ where: { userId: user.id } });
  });
}
