import { passwordProblem } from './profileForm';

export function validateEmail(email) {
  const trimmed = email.trim();
  if (!trimmed) return 'Enter your email';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return 'Enter a valid email address';
  return '';
}

export function readResetToken(searchParams) {
  const token = searchParams.get('token') ?? '';
  return /^[a-f0-9]{64}$/.test(token) ? token : '';
}

export function validateReset({ password, confirmPassword }) {
  const errors = {};
  const problem = passwordProblem(password);
  if (problem) errors.password = problem;
  if (confirmPassword !== password) errors.confirmPassword = 'The passwords do not match';
  return errors;
}