import * as passwordResetService from '../services/passwordResetService.js';

export const REQUEST_MESSAGE =
  'If that email belongs to an account, a reset link has been printed in the terminal where the server is running.';

export async function forgotPassword(req, res) {
  await passwordResetService.requestReset(req.body.email);
  res.json({ message: REQUEST_MESSAGE });
}

export async function resetPassword(req, res) {
  await passwordResetService.resetPassword(req.body);
  res.json({ message: 'Your password has been changed. You can log in with it now.' });
}