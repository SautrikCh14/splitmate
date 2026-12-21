export const NAME_MAX = 60;
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX_BYTES = 72;

export function validateProfile({ name }) {
  const trimmed = name.trim();
  if (!trimmed) return { name: 'Enter your name' };
  if (trimmed.length > NAME_MAX) return { name: `Name is too long (${NAME_MAX} characters maximum)` };
  return {};
}

export function passwordProblem(password) {
  if (Array.from(password).length < PASSWORD_MIN) return `Use at least ${PASSWORD_MIN} characters`;
  if (new TextEncoder().encode(password).length > PASSWORD_MAX_BYTES) return `Password is too long (${PASSWORD_MAX_BYTES} bytes maximum)`;
  if (!/[A-Za-z]/.test(password)) return 'Include at least one letter';
  if (!/\d/.test(password)) return 'Include at least one number';
  return '';
}

export function validateNewPassword({ currentPassword, newPassword, confirmPassword }) {
  const errors = {};

  if (!currentPassword) errors.currentPassword = 'Enter your current password';

  const problem = passwordProblem(newPassword);
  if (problem) errors.newPassword = problem;
  else if (newPassword === currentPassword) errors.newPassword = 'Choose a password different from your current one';

  if (confirmPassword !== newPassword) errors.confirmPassword = 'The passwords do not match';

  return errors;
}