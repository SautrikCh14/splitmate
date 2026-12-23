import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, cleanup, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import ForgotPassword from '../src/pages/ForgotPassword.jsx';
import ResetPassword from '../src/pages/ResetPassword.jsx';
import * as authService from '../src/services/authService.js';
import { passwordProblem, validateNewPassword } from '../src/utils/profileForm.js';
import { readResetToken, validateEmail, validateReset } from '../src/utils/resetForm.js';
import { forgotPasswordSchema, resetPasswordSchema } from '../../server/src/validators/resetValidators.js';
import { newPassword as serverPassword } from '../../server/src/validators/profileValidators.js';

vi.mock('../src/services/authService.js');

const apiError = (status, data) => Object.assign(new Error('x'), { response: { status, data } });
const networkError = () => Object.assign(new Error('Network Error'), { request: {} });

const TOKEN = 'a1'.repeat(32);
const SERVER_MESSAGE = 'If that email belongs to an account, a reset link has been printed in the terminal where the server is running.';

function renderAt(url) {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/login" element={<p>Login page</p>} />
      </Routes>
    </MemoryRouter>
  );
}

beforeEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('helpers', () => {
  it('checks the email', () => {
    expect(validateEmail('alex@example.com')).toBe('');
    expect(validateEmail('  alex@example.com  ')).toBe('');
    expect(validateEmail('')).toBe('Enter your email');
    expect(validateEmail('   ')).toBe('Enter your email');
    for (const bad of ['alex', 'alex@', '@example.com', 'alex@example', 'a b@example.com']) expect(validateEmail(bad), bad).toBe('Enter a valid email address');
  });

  it('only accepts a token that looks like a real one', () => {
    const read = (query) => readResetToken(new URLSearchParams(query));
    expect(read(`token=${TOKEN}`)).toBe(TOKEN);
    for (const query of ['', 'token=', 'token=abc', `token=${TOKEN}x`, `token=${TOKEN.toUpperCase()}`, 'other=1']) expect(read(query), query).toBe('');
  });

  it('applies the same password rules as the server (3,000 random passwords), and as the change-password form', () => {
    let state = 8128;
    const next = () => ((state = (state * 1664525 + 1013904223) >>> 0) / 4294967296);
    const pieces = ['a', 'Z', '7', ' ', '!', 'é', '😀', '₹', '9', 'xx'];
    for (let run = 0; run < 3000; run += 1) {
      const length = Math.floor(next() * 90);
      let candidate = '';
      for (let i = 0; i < length; i += 1) candidate += pieces[Math.floor(next() * pieces.length)];
      const clientOk = passwordProblem(candidate) === '';
      expect(clientOk, JSON.stringify(candidate)).toBe(serverPassword.safeParse(candidate).success);
      expect(clientOk).toBe(resetPasswordSchema.safeParse({ token: TOKEN, password: candidate }).success);
      expect(validateNewPassword({ currentPassword: 'Zq9!different', newPassword: candidate, confirmPassword: candidate }).newPassword === undefined).toBe(clientOk);
    }
  });

  it('checks the two password boxes', () => {
    expect(validateReset({ password: 'NewPassw0rd', confirmPassword: 'NewPassw0rd' })).toEqual({});
    expect(validateReset({ password: 'short', confirmPassword: 'short' }).password).toBe('Use at least 8 characters');
    expect(validateReset({ password: 'NewPassw0rd', confirmPassword: 'Other1234' }).confirmPassword).toBe('The passwords do not match');
  });
});

describe('the Forgot password page', () => {
  it('asks for a valid email before sending anything', async () => {
    const user = userEvent.setup();
    renderAt('/forgot-password');
    await user.click(screen.getByRole('button', { name: 'Get a reset link' }));
    expect(await screen.findByText('Enter your email')).toBeTruthy();
    await user.type(screen.getByLabelText('Email'), 'nope');
    await user.click(screen.getByRole('button', { name: 'Get a reset link' }));
    expect(await screen.findByText('Enter a valid email address')).toBeTruthy();
    expect(authService.requestPasswordReset).not.toHaveBeenCalled();
  });

  it('sends the trimmed email, which the server accepts, and shows the server’s answer', async () => {
    const user = userEvent.setup();
    authService.requestPasswordReset.mockResolvedValue(SERVER_MESSAGE);
    renderAt('/forgot-password');
    await user.type(screen.getByLabelText('Email'), '  Alex@Example.com ');
    await user.click(screen.getByRole('button', { name: 'Get a reset link' }));

    expect(await screen.findByText(SERVER_MESSAGE)).toBeTruthy();
    expect(authService.requestPasswordReset).toHaveBeenCalledWith('Alex@Example.com');
    expect(forgotPasswordSchema.parse({ email: authService.requestPasswordReset.mock.calls[0][0] })).toEqual({ email: 'alex@example.com' });
    expect(screen.getByText(/works once and expires after 30 minutes/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Back to log in' })).toHaveAttribute('href', '/login');
  });

  it('says plainly when the feature is switched off, as it is in production', async () => {
    const user = userEvent.setup();
    authService.requestPasswordReset.mockRejectedValue(apiError(404, { message: 'Not found' }));
    renderAt('/forgot-password');
    await user.type(screen.getByLabelText('Email'), 'alex@example.com');
    await user.click(screen.getByRole('button', { name: 'Get a reset link' }));
    expect(await screen.findByText('Password reset is not available here')).toBeTruthy();
    expect(screen.queryByLabelText('Email')).toBeNull();
  });

  it('shows a network failure, or the server’s objection to the email, and can be sent again', async () => {
    const user = userEvent.setup();
    authService.requestPasswordReset
      .mockRejectedValueOnce(networkError())
      .mockRejectedValueOnce(apiError(400, { message: 'x', errors: { email: 'Enter a valid email address' } }))
      .mockResolvedValueOnce(SERVER_MESSAGE);
    renderAt('/forgot-password');
    await user.type(screen.getByLabelText('Email'), 'alex@example.com');
    await user.click(screen.getByRole('button', { name: 'Get a reset link' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/cannot reach the server/i);
    await user.click(screen.getByRole('button', { name: 'Get a reset link' }));
    await waitFor(() => expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true'));
    await user.click(screen.getByRole('button', { name: 'Get a reset link' }));
    expect(await screen.findByText(SERVER_MESSAGE)).toBeTruthy();
  });

  it('cannot be sent twice at once', async () => {
    const user = userEvent.setup();
    let finish;
    authService.requestPasswordReset.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    renderAt('/forgot-password');
    await user.type(screen.getByLabelText('Email'), 'alex@example.com');
    await user.click(screen.getByRole('button', { name: 'Get a reset link' }));
    const button = screen.getByRole('button', { name: 'Get a reset link' });
    expect(button).toBeDisabled();
    fireEvent.submit(button.closest('form'));
    expect(authService.requestPasswordReset).toHaveBeenCalledTimes(1);
    finish(SERVER_MESSAGE);
  });
});

describe('the Reset password page', () => {
  async function fill(user, { password = 'NewPassw0rd', confirm = password } = {}) {
    if (password) await user.type(screen.getByLabelText('New password'), password);
    if (confirm) await user.type(screen.getByLabelText('Confirm new password'), confirm);
    await user.click(screen.getByRole('button', { name: 'Change password' }));
  }

  it('refuses a missing or malformed link, and offers a new one', () => {
    for (const url of ['/reset-password', '/reset-password?token=abc', `/reset-password?token=${TOKEN}zz`]) {
      cleanup();
      renderAt(url);
      expect(screen.getByRole('alert')).toHaveTextContent('This reset link is invalid or has expired');
      expect(screen.getByRole('link', { name: 'Get a new link' })).toHaveAttribute('href', '/forgot-password');
      expect(screen.queryByLabelText('New password')).toBeNull();
    }
  });

  it('explains each password mistake and sends nothing', async () => {
    const cases = [
      [{ password: 'Ab1' }, 'Use at least 8 characters'],
      [{ password: '12345678' }, 'Include at least one letter'],
      [{ password: 'abcdefgh' }, 'Include at least one number'],
      [{ confirm: 'Other1234' }, 'The passwords do not match'],
    ];
    for (const [options, message] of cases) {
      cleanup();
      const user = userEvent.setup();
      renderAt(`/reset-password?token=${TOKEN}`);
      await fill(user, options);
      expect(await screen.findByText(message), message).toBeTruthy();
    }
    expect(authService.resetPassword).not.toHaveBeenCalled();
  });

  it('sends only the token and the password, as the server expects, and then offers to log in', async () => {
    const user = userEvent.setup();
    authService.resetPassword.mockResolvedValue();
    renderAt(`/reset-password?token=${TOKEN}`);
    await fill(user);

    expect(await screen.findByText('Password changed')).toBeTruthy();
    const sent = authService.resetPassword.mock.calls[0][0];
    expect(sent).toEqual({ token: TOKEN, password: 'NewPassw0rd' });
    expect(resetPasswordSchema.safeParse(sent).success).toBe(true);
    expect(screen.getByRole('link', { name: 'Go to log in' })).toHaveAttribute('href', '/login');
  });

  it('shows the invalid-link page when the server says the link is used up or expired', async () => {
    const user = userEvent.setup();
    authService.resetPassword.mockRejectedValue(apiError(400, { message: 'This reset link is invalid or has expired', errors: { token: 'This reset link is invalid or has expired' } }));
    renderAt(`/reset-password?token=${TOKEN}`);
    await fill(user);
    expect(await screen.findByRole('alert')).toHaveTextContent('This reset link is invalid or has expired');
    expect(screen.getByRole('link', { name: 'Get a new link' })).toBeTruthy();
  });

  it('shows the server’s objection to the password beside the box, or a network failure', async () => {
    const user = userEvent.setup();
    authService.resetPassword
      .mockRejectedValueOnce(apiError(400, { message: 'x', errors: { password: 'Include at least one number' } }))
      .mockRejectedValueOnce(networkError());
    renderAt(`/reset-password?token=${TOKEN}`);
    await fill(user);
    expect(await screen.findByText('Include at least one number')).toBeTruthy();
    expect(screen.getByLabelText('New password')).toHaveAttribute('aria-invalid', 'true');

    await user.click(screen.getByRole('button', { name: 'Change password' }));
    expect(await screen.findByText(/cannot reach the server/i)).toBeTruthy();
    expect(screen.getByLabelText('New password')).toHaveValue('NewPassw0rd');
  });

  it('cannot be sent twice at once', async () => {
    const user = userEvent.setup();
    let finish;
    authService.resetPassword.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    renderAt(`/reset-password?token=${TOKEN}`);
    await fill(user);
    const button = screen.getByRole('button', { name: 'Change password' });
    expect(button).toBeDisabled();
    fireEvent.submit(button.closest('form'));
    expect(authService.resetPassword).toHaveBeenCalledTimes(1);
    finish();
  });
});