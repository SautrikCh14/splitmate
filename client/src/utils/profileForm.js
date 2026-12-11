export const NAME_MAX = 60;
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX_BYTES = 72;

export function validateProfile({ name }) {
  const trimmed = name.trim();
  if (!trimmed) return { name: 'Enter your name' };
  if (trimmed.length > NAME_MAX) return { name: `Name is too long (${NAME_MAX} characters maximum)` };
  return {};
}

export function validateNewPassword({ currentPassword, newPassword, confirmPassword }) {
  const errors = {};

  if (!currentPassword) errors.currentPassword = 'Enter your current password';

  if (Array.from(newPassword).length < PASSWORD_MIN) errors.newPassword = `Use at least ${PASSWORD_MIN} characters`;
  else if (new TextEncoder().encode(newPassword).length > PASSWORD_MAX_BYTES) {
    errors.newPassword = `Password is too long (${PASSWORD_MAX_BYTES} bytes maximum)`;
  } else if (!/[A-Za-z]/.test(newPassword)) errors.newPassword = 'Include at least one letter';
  else if (!/\d/.test(newPassword)) errors.newPassword = 'Include at least one number';
  else if (newPassword === currentPassword) errors.newPassword = 'Choose a password different from your current one';

  if (confirmPassword !== newPassword) errors.confirmPassword = 'The passwords do not match';

  return errors;
}