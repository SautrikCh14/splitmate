import bcrypt from 'bcrypt';
import { prisma } from '../config/db.js';
import { AppError } from '../utils/AppError.js';
import { sendResetEmail } from './emailService.js';
import { buildResetLink, expiryFrom, generateToken, hashToken } from '../utils/resetToken.js';

const BCRYPT_ROUNDS = 12;
const INVALID_LINK = 'This reset link is invalid or has expired';

const invalidLink = () => new AppError(400, INVALID_LINK, { token: INVALID_LINK });
const clientUrl = () => process.env.CLIENT_URL ?? 'http://localhost:5173';

export async function requestReset(email, now = new Date()) {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || user.deletedAt) return;

  const token = generateToken();
  await prisma.$transaction([
    prisma.passwordResetToken.deleteMany({ where: { userId: user.id } }),
    prisma.passwordResetToken.create({
      data: { userId: user.id, tokenHash: hashToken(token), expiresAt: expiryFrom(now) },
    }),
  ]);

  sendResetEmail(user.email, buildResetLink(clientUrl(), token));
}

export async function resetPassword({ token, password }, now = new Date()) {
  const record = await prisma.passwordResetToken.findUnique({ where: { tokenHash: hashToken(token) } });
  if (!record || record.usedAt || record.expiresAt <= now) throw invalidLink();

  const user = await prisma.user.findUnique({ where: { id: record.userId } });
  if (!user || user.deletedAt) throw invalidLink();

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

  await prisma.$transaction(async (tx) => {
    const claimed = await tx.passwordResetToken.updateMany({
      where: { id: record.id, usedAt: null, expiresAt: { gt: now } },
      data: { usedAt: now },
    });
    if (claimed.count !== 1) throw invalidLink();

    await tx.user.update({ where: { id: user.id }, data: {
      passwordHash,
      tokenVersion: { increment: 1 },
      // Using an emailed link also proves the address belongs to this person
      emailVerifiedAt: user.emailVerifiedAt ?? now,
    } });
    await tx.passwordResetToken.deleteMany({ where: { userId: user.id, id: { not: record.id } } });
  });
}