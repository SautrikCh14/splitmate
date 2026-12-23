import { registerUser, loginUser, signOutEverywhere } from '../services/authService.js';
import { setAuthCookie, clearAuthCookie } from '../utils/authCookie.js';

export async function register(req, res) {
  const { user, tokenVersion } = await registerUser(req.body);
  setAuthCookie(res, { userId: user.id, tokenVersion }, false);
  res.status(201).json({ user });
}

export async function login(req, res) {
  const { user, tokenVersion } = await loginUser(req.body);
  setAuthCookie(res, { userId: user.id, tokenVersion }, req.body.remember);
  res.json({ user });
}

export function logout(req, res) {
  clearAuthCookie(res);
  res.json({ message: 'Logged out' });
}

export async function logoutEverywhere(req, res) {
  await signOutEverywhere(req.user.id);
  clearAuthCookie(res);
  res.json({ message: 'Logged out of every device' });
}

export function me(req, res) {
  res.json({ user: req.user });
}