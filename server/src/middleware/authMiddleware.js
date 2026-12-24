import { COOKIE_NAME, readSessionFromToken } from '../utils/authCookie.js';
import { findSessionUser } from '../services/authService.js';
import { AppError } from '../utils/AppError.js';

export async function requireAuth(req, res, next) {
  const token = req.cookies?.[COOKIE_NAME];
  if (!token) throw new AppError(401, 'Please log in to continue');

  const session = readSessionFromToken(token);
  if (!session) throw new AppError(401, 'Your session has expired. Please log in again.');

  const user = await findSessionUser(session.userId, session.tokenVersion);
  if (!user) throw new AppError(401, 'Your session has expired. Please log in again.');

  req.user = user;
  req.auth = { remember: session.remember };
  next();
}