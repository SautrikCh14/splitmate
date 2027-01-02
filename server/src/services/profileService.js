import bcrypt from 'bcrypt';
import { randomBytes } from 'node:crypto';
import { prisma } from '../config/db.js';
import { AppError } from '../utils/AppError.js';
import { userHasOutstandingBalance } from './balanceService.js';

const BCRYPT_ROUNDS = 12;
const publicFields = { id: true, name: true, email: true, preferredCurrency: true, createdAt: true };

export function joinNames(names) {
  const quoted = names.map((name) => `“${name}”`);
  if (quoted.length <= 1) return quoted.join('');
  return `${quoted.slice(0, -1).join(', ')} and ${quoted.at(-1)}`;
}

function fieldError(field, message) {
  return new AppError(400, message, { [field]: message });
}

async function loadActiveUser(userId) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user || user.deletedAt) throw new AppError(401, 'Please log in again');
  return user;
}

export async function updateProfile(actor, input) {
  await loadActiveUser(actor.id);
  return prisma.user.update({
    where: { id: actor.id },
    data: { name: input.name, preferredCurrency: input.preferredCurrency },
    select: publicFields,
  });
}

export async function changePassword(actor, input) {
  const user = await loadActiveUser(actor.id);
  const matches = await bcrypt.compare(input.currentPassword, user.passwordHash);
  if (!matches) throw fieldError('currentPassword', 'That is not your current password');

  const passwordHash = await bcrypt.hash(input.newPassword, BCRYPT_ROUNDS);
  const updated = await prisma.user.update({
    where: { id: actor.id },
    data: { passwordHash, tokenVersion: { increment: 1 } },
    select: { tokenVersion: true },
  });
  return { tokenVersion: updated.tokenVersion };
}
export async function deleteAccount(actor, input) {
  const user = await loadActiveUser(actor.id);
  const matches = await bcrypt.compare(input.password, user.passwordHash);
  if (!matches) throw fieldError('password', 'That is not your password');

  const memberships = await prisma.groupMember.findMany({
    where: { userId: actor.id },
    select: { role: true, group: { select: { id: true, name: true } } },
  });

  const owned = memberships.filter((membership) => membership.role === 'OWNER').map((membership) => membership.group.name);
  if (owned.length > 0) {
    throw new AppError(
      409,
      `You own ${joinNames(owned)}. Hand ownership to someone else, or delete the group, before deleting your account.`
    );
  }

  const unsettled = [];
  for (const { group } of memberships) {
    if (await userHasOutstandingBalance(group.id, actor.id)) unsettled.push(group.name);
  }
  if (unsettled.length > 0) {
    throw new AppError(409, `You still have an unsettled balance in ${joinNames(unsettled)}. Settle up before deleting your account.`);
  }

  const unusableHash = await bcrypt.hash(randomBytes(32).toString('hex'), BCRYPT_ROUNDS);
  await prisma.$transaction([
    prisma.groupMember.deleteMany({ where: { userId: actor.id } }),
    prisma.user.update({
      where: { id: actor.id },
      data: {
        name: 'Deleted user',
        email: `deleted-${actor.id}@deleted.invalid`,
        passwordHash: unusableHash,
        googleId: null,
        deletedAt: new Date(),
      },
    }),
  ]);
}