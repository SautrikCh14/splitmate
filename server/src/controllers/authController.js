import { registerUser, loginUser, signOutEverywhere } from '../services/authService.js';
import { loginWithGoogle } from '../services/googleAuthService.js';
import { resendVerification, verifyEmail } from '../services/verificationService.js';
import { setAuthCookie, clearAuthCookie } from '../utils/authCookie.js';

export async function register(req, res) {
  const { user } = await registerUser(req.body);
  // No login cookie until the email is verified
  res.status(201).json({ email: user.email, message: 'Check your email to verify your account.' });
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
export async function verify(req, res) {
  await verifyEmail(req.body.token);
  res.json({ message: 'Your email is verified. You can log in now.' });
}

export async function resend(req, res) {
  await resendVerification(req.body.email);
  res.json({ message: 'If that account still needs verifying, we have sent a new link.' });
}

export async function google(req, res) {
  const { user, tokenVersion } = await loginWithGoogle(req.body.credential);
  setAuthCookie(res, { userId: user.id, tokenVersion }, false);
  res.json({ user });
}
