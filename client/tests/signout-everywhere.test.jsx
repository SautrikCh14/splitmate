import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, cleanup, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { Toaster } from 'sonner';
import AuthProvider from '../src/context/AuthProvider.jsx';
import ProtectedRoute from '../src/components/auth/ProtectedRoute.jsx';
import Settings from '../src/pages/Settings.jsx';
import { useAuth } from '../src/hooks/useAuth.js';
import * as authService from '../src/services/authService.js';

vi.mock('../src/services/authService.js');
vi.mock('../src/services/profileService.js');

const apiError = (status, data) => Object.assign(new Error('x'), { response: { status, data } });
const networkError = () => Object.assign(new Error('Network Error'), { request: {} });
const alex = { id: 'alex', name: 'Alex Sharma', email: 'alex@example.com', preferredCurrency: 'INR' };

function Who() {
  const { user } = useAuth();
  return user ? <p data-testid="who">{user.name}</p> : null;
}

async function ready() {
  authService.getCurrentUser.mockResolvedValue(alex);
  render(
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
  await screen.findByRole('heading', { level: 2, name: 'Devices' });
}

beforeEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('logging out of every device', () => {
  it('explains itself and sits between the password and delete sections', async () => {
    await ready();
    const headings = screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent);
    expect(headings).toEqual(['Profile', 'Password', 'Devices', 'Delete account']);
    expect(screen.getByText(/Changing your password does the same for every other device/)).toBeTruthy();
  });

  it('asks first, and does nothing if cancelled', async () => {
    const user = userEvent.setup();
    await ready();
    await user.click(screen.getByRole('button', { name: 'Log out of all devices' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('Log out of every device?')).toBeTruthy();
    expect(authService.logoutEverywhere).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(authService.logoutEverywhere).not.toHaveBeenCalled();
    expect(screen.getByTestId('who')).toBeTruthy();
  });

  it('logs out on the server, then here, and returns to the start page', async () => {
    const user = userEvent.setup();
    authService.logoutEverywhere.mockResolvedValue();
    await ready();
    await user.click(screen.getByRole('button', { name: 'Log out of all devices' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Log out everywhere' }));

    expect(await screen.findByText('Landing page')).toBeTruthy();
    expect(authService.logoutEverywhere).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('who')).toBeNull();
  });

  it('stays signed in, and says why, when the server cannot do it', async () => {
    const user = userEvent.setup();
    authService.logoutEverywhere.mockRejectedValueOnce(apiError(500, { message: 'Something went wrong on our side. Please try again.' }));
    await ready();
    await user.click(screen.getByRole('button', { name: 'Log out of all devices' }));
    const dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Log out everywhere' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Something went wrong on our side');
    expect(screen.getByTestId('who')).toBeTruthy();

    authService.logoutEverywhere.mockRejectedValueOnce(networkError());
    await user.click(within(dialog).getByRole('button', { name: 'Log out everywhere' }));
    expect(await within(dialog).findByText(/cannot reach the server/i)).toBeTruthy();
    expect(screen.queryByText('Landing page')).toBeNull();
  });
});