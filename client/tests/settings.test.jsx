import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, cleanup, within, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { Toaster } from 'sonner';
import AuthProvider from '../src/context/AuthProvider.jsx';
import ProtectedRoute from '../src/components/auth/ProtectedRoute.jsx';
import Settings from '../src/pages/Settings.jsx';
import { useAuth } from '../src/hooks/useAuth.js';
import * as authService from '../src/services/authService.js';
import * as profileService from '../src/services/profileService.js';
import { CURRENCY_OPTIONS } from '../src/utils/currencies.js';
import { validateNewPassword, validateProfile } from '../src/utils/profileForm.js';
import { changePasswordSchema, deleteAccountSchema, SUPPORTED_CURRENCIES, updateProfileSchema } from '../../server/src/validators/profileValidators.js';

vi.mock('../src/services/authService.js');
vi.mock('../src/services/profileService.js');

const apiError = (status, data) => Object.assign(new Error('x'), { response: { status, data } });
const networkError = () => Object.assign(new Error('Network Error'), { request: {} });

const alex = { id: 'alex', name: 'Alex Sharma', email: 'alex@example.com', preferredCurrency: 'INR' };

function Who() {
  const { user } = useAuth();
  return user ? <p data-testid="who">{`${user.name}|${user.preferredCurrency}`}</p> : null;
}

function renderSettings() {
  authService.getCurrentUser.mockResolvedValue(alex);
  return render(
    <MemoryRouter initialEntries={['/settings']}>
      <AuthProvider>
        <Routes>
          <Route element={<ProtectedRoute />}>
            <Route
              path="/settings"
              element={
                <>
                  <Settings />
                  <Who />
                </>
              }
            />
          </Route>
          <Route path="/" element={<p>Landing page</p>} />
          <Route path="/login" element={<p>Login page</p>} />
        </Routes>
        <Toaster />
      </AuthProvider>
    </MemoryRouter>
  );
}

async function ready() {
  renderSettings();
  await screen.findByLabelText('Name');
}

beforeEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('profile helpers', () => {
  it('checks the name', () => {
    expect(validateProfile({ name: 'Alex' })).toEqual({});
    expect(validateProfile({ name: '   ' })).toEqual({ name: 'Enter your name' });
    expect(validateProfile({ name: 'x'.repeat(61) }).name).toMatch(/too long/);
    expect(validateProfile({ name: 'x'.repeat(60) })).toEqual({});
  });

  it('checks the new password, one rule at a time', () => {
    const check = (over) => validateNewPassword({ currentPassword: 'OldPassw0rd', newPassword: 'NewPassw0rd', confirmPassword: 'NewPassw0rd', ...over });
    expect(check({})).toEqual({});
    expect(check({ currentPassword: '' }).currentPassword).toBe('Enter your current password');
    expect(check({ newPassword: 'Ab1', confirmPassword: 'Ab1' }).newPassword).toBe('Use at least 8 characters');
    expect(check({ newPassword: '12345678', confirmPassword: '12345678' }).newPassword).toBe('Include at least one letter');
    expect(check({ newPassword: 'abcdefgh', confirmPassword: 'abcdefgh' }).newPassword).toBe('Include at least one number');
    expect(check({ newPassword: 'OldPassw0rd', confirmPassword: 'OldPassw0rd' }).newPassword).toBe('Choose a password different from your current one');
    expect(check({ confirmPassword: 'Different1' }).confirmPassword).toBe('The passwords do not match');
    expect(check({ newPassword: `a1${'é'.repeat(36)}`, confirmPassword: `a1${'é'.repeat(36)}` }).newPassword).toMatch(/72 bytes/);
  });

  it('accepts and refuses exactly the same passwords as the server (3,000 random ones)', () => {
    let state = 424242;
    const next = () => ((state = (state * 1664525 + 1013904223) >>> 0) / 4294967296);
    const alphabet = 'abcdefXYZ0123456789 !@#$%^&*()_+-=é€😀ñ';
    const characters = [...alphabet];
    for (let run = 0; run < 3000; run += 1) {
      const length = Math.floor(next() * 90);
      let candidate = '';
      for (let i = 0; i < length; i += 1) candidate += characters[Math.floor(next() * characters.length)];

      const clientAccepts = !validateNewPassword({ currentPassword: 'Zq9!different', newPassword: candidate, confirmPassword: candidate }).newPassword;
      const serverAccepts = changePasswordSchema.safeParse({ currentPassword: 'Zq9!different', newPassword: candidate }).success;
      expect(clientAccepts, JSON.stringify(candidate)).toBe(serverAccepts);
    }
  });

  it('offers exactly the currencies the server accepts', () => {
    expect(CURRENCY_OPTIONS.map((option) => option.value)).toEqual(SUPPORTED_CURRENCIES);
  });
});

describe('the profile form', () => {
  it('shows the current details, with the email locked and nothing to save yet', async () => {
    await ready();
    expect(screen.getByLabelText('Name')).toHaveValue('Alex Sharma');
    expect(screen.getByLabelText('Email')).toHaveValue('alex@example.com');
    expect(screen.getByLabelText('Email')).toBeDisabled();
    expect(screen.getByLabelText('Preferred currency')).toHaveValue('INR');
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled();
    expect(within(screen.getByLabelText('Preferred currency')).getAllByRole('option')).toHaveLength(CURRENCY_OPTIONS.length);
  });

  it('saves the trimmed name and the currency, and the rest of the app sees the change at once', async () => {
    const user = userEvent.setup();
    profileService.updateProfile.mockResolvedValue({ ...alex, name: 'Alex S', preferredCurrency: 'USD' });
    await ready();

    await user.clear(screen.getByLabelText('Name'));
    await user.type(screen.getByLabelText('Name'), '  Alex S  ');
    await user.selectOptions(screen.getByLabelText('Preferred currency'), 'USD');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(screen.getByTestId('who')).toHaveTextContent('Alex S|USD'));
    expect(profileService.updateProfile).toHaveBeenCalledWith({ name: 'Alex S', preferredCurrency: 'USD' });
    expect((await screen.findAllByText('Profile updated')).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled();
  });

  it('every request it makes is accepted by the server’s validation', async () => {
    const user = userEvent.setup();
    profileService.updateProfile.mockResolvedValue(alex);
    await ready();
    await user.type(screen.getByLabelText('Name'), ' Jr');
    await user.selectOptions(screen.getByLabelText('Preferred currency'), 'GBP');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(profileService.updateProfile).toHaveBeenCalled());
    expect(updateProfileSchema.safeParse(profileService.updateProfile.mock.calls[0][0]).success).toBe(true);
  });

  it('will not save a blank name', async () => {
    const user = userEvent.setup();
    await ready();
    await user.clear(screen.getByLabelText('Name'));
    await user.type(screen.getByLabelText('Name'), '   ');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Enter your name')).toBeTruthy();
    expect(profileService.updateProfile).not.toHaveBeenCalled();
  });

  it('shows the server’s objection beside the field, or a banner for a network failure', async () => {
    const user = userEvent.setup();
    profileService.updateProfile.mockRejectedValueOnce(apiError(400, { message: 'x', errors: { name: 'Name is too long (60 characters maximum)' } }));
    await ready();
    await user.type(screen.getByLabelText('Name'), 'x');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText(/name is too long/i)).toBeTruthy();

    profileService.updateProfile.mockRejectedValueOnce(networkError());
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/cannot reach the server/i);
    expect(screen.getByTestId('who')).toHaveTextContent('Alex Sharma|INR');
  });
});

describe('the password form', () => {
  async function fill(user, { current = 'OldPassw0rd', next = 'NewPassw0rd', confirm = next } = {}) {
    if (current) await user.type(screen.getByLabelText('Current password'), current);
    if (next) await user.type(screen.getByLabelText('New password'), next);
    if (confirm) await user.type(screen.getByLabelText('Confirm new password'), confirm);
    await user.click(screen.getByRole('button', { name: 'Update password' }));
  }

  it('explains each mistake and sends nothing', async () => {
    const cases = [
      [{ current: '' }, 'Enter your current password'],
      [{ next: 'Ab1' }, 'Use at least 8 characters'],
      [{ next: '12345678' }, 'Include at least one letter'],
      [{ next: 'abcdefgh' }, 'Include at least one number'],
      [{ next: 'OldPassw0rd' }, 'Choose a password different from your current one'],
      [{ confirm: 'Other1234' }, 'The passwords do not match'],
    ];
    for (const [options, message] of cases) {
      cleanup();
      const user = userEvent.setup();
      await ready();
      await fill(user, options);
      expect(await screen.findByText(message), message).toBeTruthy();
    }
    expect(profileService.changePassword).not.toHaveBeenCalled();
  });

  it('sends only the two passwords, clears the form and confirms', async () => {
    const user = userEvent.setup();
    profileService.changePassword.mockResolvedValue();
    await ready();
    await fill(user);

    await waitFor(() => expect(profileService.changePassword).toHaveBeenCalledTimes(1));
    const sent = profileService.changePassword.mock.calls[0][0];
    expect(sent).toEqual({ currentPassword: 'OldPassw0rd', newPassword: 'NewPassw0rd' });
    expect(changePasswordSchema.safeParse(sent).success).toBe(true);
    expect((await screen.findAllByText('Password updated')).length).toBeGreaterThan(0);
    expect(screen.getByLabelText('Current password')).toHaveValue('');
    expect(screen.getByLabelText('New password')).toHaveValue('');
    expect(screen.getByLabelText('Confirm new password')).toHaveValue('');
  });

  it('says the current password is wrong beside that field, and keeps the person logged in', async () => {
    const user = userEvent.setup();
    profileService.changePassword.mockRejectedValue(
      apiError(400, { message: 'x', errors: { currentPassword: 'That is not your current password' } })
    );
    await ready();
    await fill(user, { current: 'wrongOne1' });
    expect(await screen.findByText('That is not your current password')).toBeTruthy();
    expect(screen.getByLabelText('Current password')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByTestId('who')).toBeTruthy();
    expect(screen.getByLabelText('New password')).toHaveValue('NewPassw0rd');
  });

  it('shows a banner for a network failure, and cannot be submitted twice at once', async () => {
    const user = userEvent.setup();
    let finish;
    profileService.changePassword.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    await ready();
    await fill(user);
    const button = screen.getByRole('button', { name: 'Update password' });
    expect(button).toBeDisabled();
    fireEvent.submit(button.closest('form'));
    expect(profileService.changePassword).toHaveBeenCalledTimes(1);
    finish();

    cleanup();
    profileService.changePassword.mockRejectedValue(networkError());
    const second = userEvent.setup();
    await ready();
    await fill(second);
    expect(await screen.findByRole('alert')).toHaveTextContent(/cannot reach the server/i);
  });
});

describe('deleting the account', () => {
  async function openDialog(user) {
    await user.click(screen.getByRole('button', { name: 'Delete my account' }));
    return screen.getByRole('dialog');
  }

  it('asks for the password first, and sends nothing without it', async () => {
    const user = userEvent.setup();
    await ready();
    const dialog = await openDialog(user);
    expect(within(dialog).getByText('Delete your account?')).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: 'Delete account' }));
    expect(await within(dialog).findByText('Enter your password to confirm')).toBeTruthy();
    expect(profileService.deleteAccount).not.toHaveBeenCalled();
  });

  it('deletes with the password, then signs the person out and returns to the start page', async () => {
    const user = userEvent.setup();
    profileService.deleteAccount.mockResolvedValue();
    await ready();
    const dialog = await openDialog(user);
    await user.type(within(dialog).getByLabelText('Your password'), 'OldPassw0rd');
    await user.click(within(dialog).getByRole('button', { name: 'Delete account' }));

    expect(await screen.findByText('Landing page')).toBeTruthy();
    expect(profileService.deleteAccount).toHaveBeenCalledWith('OldPassw0rd');
    expect(deleteAccountSchema.safeParse({ password: profileService.deleteAccount.mock.calls[0][0] }).success).toBe(true);
    expect(screen.queryByTestId('who')).toBeNull();
  });

  it('shows a wrong password beside the field and stays put', async () => {
    const user = userEvent.setup();
    profileService.deleteAccount.mockRejectedValue(apiError(400, { message: 'x', errors: { password: 'That is not your password' } }));
    await ready();
    const dialog = await openDialog(user);
    await user.type(within(dialog).getByLabelText('Your password'), 'nope');
    await user.click(within(dialog).getByRole('button', { name: 'Delete account' }));
    expect(await within(dialog).findByText('That is not your password')).toBeTruthy();
    expect(screen.queryByText('Landing page')).toBeNull();
    expect(screen.getByTestId('who')).toBeTruthy();
  });

  it('explains why it is refused, naming the groups, and stays put', async () => {
    const user = userEvent.setup();
    profileService.deleteAccount.mockRejectedValue(
      apiError(409, { message: 'You own “Goa Trip”. Hand ownership to someone else, or delete the group, before deleting your account.' })
    );
    await ready();
    const dialog = await openDialog(user);
    await user.type(within(dialog).getByLabelText('Your password'), 'OldPassw0rd');
    await user.click(within(dialog).getByRole('button', { name: 'Delete account' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('You own “Goa Trip”');
    expect(screen.getByTestId('who')).toBeTruthy();
  });

  it('can be cancelled, and starts empty the next time', async () => {
    const user = userEvent.setup();
    await ready();
    let dialog = await openDialog(user);
    await user.type(within(dialog).getByLabelText('Your password'), 'OldPassw0rd');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(profileService.deleteAccount).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    dialog = await openDialog(user);
    expect(within(dialog).getByLabelText('Your password')).toHaveValue('');
  });
});

describe('the Settings page', () => {
  it('is locked behind login', async () => {
    authService.getCurrentUser.mockRejectedValue(apiError(401, {}));
    render(
      <MemoryRouter initialEntries={['/settings']}>
        <AuthProvider>
          <Routes>
            <Route element={<ProtectedRoute />}>
              <Route path="/settings" element={<Settings />} />
            </Route>
            <Route path="/login" element={<p>Login page</p>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    );
    expect(await screen.findByText('Login page')).toBeTruthy();
    expect(profileService.updateProfile).not.toHaveBeenCalled();
  });

  it('has the three sections', async () => {
    await ready();
    for (const name of ['Profile', 'Password', 'Delete account']) {
      expect(screen.getByRole('heading', { level: 2, name })).toBeTruthy();
    }
  });
});