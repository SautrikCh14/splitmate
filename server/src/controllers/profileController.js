import * as profileService from '../services/profileService.js';

export async function updateProfile(req, res) {
  const user = await profileService.updateProfile(req.user, req.body);
  res.json({ user });
}

export async function changePassword(req, res) {
  await profileService.changePassword(req.user, req.body);
  res.json({ message: 'Password updated' });
}

export async function deleteAccount(req, res) {
  await profileService.deleteAccount(req.user, req.body);
  res.clearCookie('splitmate_token', { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production' });
  res.json({ message: 'Account deleted' });
}