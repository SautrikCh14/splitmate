import bcrypt from 'bcrypt';
import { prisma } from '../config/db.js';
import { AppError } from '../utils/AppError.js';
import { issueVerification } from './verificationService.js';

const BCRYPT_ROUNDS = 12;

const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', BCRYPT_ROUNDS);

export function toPublicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    avatar: user.avatar,
    preferredCurrency: user.preferredCurrency,
    theme: user.theme,
    notificationPrefs: user.notificationPrefs,
    createdAt: user.createdAt,
  };
}

export async function registerUser({ name, email, password }) {
  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

  try {
    const user = await prisma.user.create({ data: { name, email, passwordHash } });
    await issueVerification(user);
    return { user: toPublicUser(user) };
  } catch (error) {
    if (error.code === 'P2002') {
      throw new AppError(409, 'An account with this email already exists', {
        email: 'An account with this email already exists',
      });
    }
    throw error;
  }
}

export async function loginUser({ email, password }) {
  const user = await prisma.user.findUnique({ where: { email } });
  const passwordMatches = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);

  if (!user || user.deletedAt || !passwordMatches) {
    throw new AppError(401, 'Invalid email or password');
  }
  // Checked after the password, so this does not reveal which emails have accounts
  if (!user.emailVerifiedAt) {
    throw new AppError(403, 'Please verify your email before logging in. Check your inbox and spam folder.');
  }
  return { user: toPublicUser(user), tokenVersion: user.tokenVersion };
}

export async function findActiveUserById(id) {
  const user = await prisma.user.findUnique({ where: { id } });
  if (!user || user.deletedAt) return null;
  return toPublicUser(user);
}

export async function findSessionUser(id, tokenVersion) {
  const user = await prisma.user.findUnique({ where: { id } });
  if (!user || user.deletedAt || user.tokenVersion !== tokenVersion) return null;
  return toPublicUser(user);
}

export async function signOutEverywhere(userId) {
  await prisma.user.update({ where: { id: userId }, data: { tokenVersion: { increment: 1 } } });
}