import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import axe from 'axe-core';
import AuthProvider from '../src/context/AuthProvider.jsx';
import ProtectedRoute from '../src/components/auth/ProtectedRoute.jsx';
import Settings from '../src/pages/Settings.jsx';
import Recurring from '../src/pages/Recurring.jsx';
import RecurringEditor from '../src/pages/RecurringEditor.jsx';
import ForgotPassword from '../src/pages/ForgotPassword.jsx';
import ResetPassword from '../src/pages/ResetPassword.jsx';
import CommentSection from '../src/components/comments/CommentSection.jsx';
import * as authService from '../src/services/authService.js';
import * as groupService from '../src/services/groupService.js';
import * as expenseService from '../src/services/expenseService.js';
import * as recurringService from '../src/services/recurringService.js';
import * as commentService from '../src/services/commentService.js';
import { shapeRecurring } from '../../server/src/utils/recurringReport.js';
import { shapeComment } from '../../server/src/utils/commentReport.js';

vi.mock('../src/services/authService.js');
vi.mock('../src/services/groupService.js');
vi.mock('../src/services/expenseService.js');
vi.mock('../src/services/recurringService.js');
vi.mock('../src/services/commentService.js');
vi.mock('../src/services/profileService.js');

const alex = { id: 'alex', name: 'Alex Sharma', email: 'alex@example.com', preferredCurrency: 'INR' };
const members = [
  { userId: 'alex', name: 'Alex Sharma' },
  { userId: 'rahul', name: 'Rahul Verma' },
];
const group = { id: 'g1', name: 'Flat', currency: 'INR', members };
const names = new Map(members.map((m) => [m.userId, m.name]));
const groups = new Map([['g1', { name: 'Flat', currency: 'INR' }]]);
const TOKEN = 'a1'.repeat(32);

const row = (over = {}) => ({
  id: 'r1', groupId: 'g1', description: 'Rent', amount: 10000, category: 'UTILITIES', splitType: 'EQUAL', frequency: 'MONTHLY',
  nextDueDate: '2027-01-01', endDate: null, lastGeneratedAt: null, isActive: true, createdById: 'alex', paidById: 'alex',
  splitConfig: { participants: members.map((m) => ({ userId: m.userId })), anchorDay: 1 }, ...over,
});
const shape = (over = {}, role = 'OWNER') => shapeRecurring(row(over), { groups, names, roles: new Map([['g1', role]]), viewerId: 'alex' });

async function problems(container) {
  const results = await axe.run(container, {
    runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'] },
    rules: { 'color-contrast': { enabled: false }, region: { enabled: false } },
  });
  return results.violations.map((violation) => `${violation.id}: ${violation.help} -> ${violation.nodes.slice(0, 3).map((node) => node.target.join(' ')).join(' | ')}`);
}

function inApp(url, routes) {
  authService.getCurrentUser.mockResolvedValue(alex);
  return render(
    <MemoryRouter initialEntries={[url]}>
      <AuthProvider>
        <Routes>
          <Route element={<ProtectedRoute />}>{routes}</Route>
        </Routes>
      </AuthProvider>
    </MemoryRouter>
  );
}

beforeEach(() => {
  cleanup();
  vi.resetAllMocks();
  groupService.listGroups.mockResolvedValue([{ id: 'g1', name: 'Flat' }]);
  groupService.getGroup.mockResolvedValue(group);
  expenseService.previewExpense.mockImplementation(async (payload) => ({
    amount: payload.amount,
    splitType: payload.splitType,
    splits: payload.participants.map((p) => ({ userId: p.userId, name: names.get(p.userId), amount: 0, percentage: null, shares: null })),
  }));
});

describe('accessibility: Settings', () => {
  const settings = () => inApp('/settings', <Route path="/settings" element={<Settings />} />);

  it('the page', async () => {
    const { container } = settings();
    await screen.findByRole('heading', { level: 2, name: 'Devices' });
    expect(await problems(container)).toEqual([]);
  });

  it('with the delete-account dialog open', async () => {
    const user = userEvent.setup();
    const { container } = settings();
    await user.click(await screen.findByRole('button', { name: 'Delete my account' }));
    expect(await problems(container)).toEqual([]);
  });

  it('with the log-out-everywhere dialog open', async () => {
    const user = userEvent.setup();
    const { container } = settings();
    await user.click(await screen.findByRole('button', { name: 'Log out of all devices' }));
    expect(await problems(container)).toEqual([]);
  });

  it('with every error showing', async () => {
    const user = userEvent.setup();
    const { container } = settings();
    await user.click(await screen.findByRole('button', { name: 'Update password' }));
    await screen.findByText('Enter your current password');
    expect(await problems(container)).toEqual([]);
  });
});

describe('accessibility: Recurring expenses', () => {
  it('the list, with active, paused and finished ones', async () => {
    recurringService.listRecurring.mockResolvedValue([
      shape(),
      shape({ id: 'r2', description: 'Gym', isActive: false, splitConfig: { participants: [{ userId: 'alex' }], anchorDay: 1, pausedReason: 'Someone left' } }),
      shape({ id: 'r3', description: 'Old plan', isActive: false, endDate: '2026-10-01', nextDueDate: '2026-11-01' }),
    ]);
    const { container } = inApp('/recurring', <Route path="/recurring" element={<Recurring />} />);
    await screen.findByRole('article', { name: 'Rent' });
    expect(await problems(container)).toEqual([]);
  });

  it('the empty list, and the delete dialog', async () => {
    const user = userEvent.setup();
    recurringService.listRecurring.mockResolvedValue([]);
    const empty = inApp('/recurring', <Route path="/recurring" element={<Recurring />} />);
    await screen.findByText('No recurring expenses yet');
    expect(await problems(empty.container)).toEqual([]);

    cleanup();
    recurringService.listRecurring.mockResolvedValue([shape()]);
    const { container } = inApp('/recurring', <Route path="/recurring" element={<Recurring />} />);
    await user.click(await screen.findByRole('button', { name: 'Delete Rent' }));
    expect(await problems(container)).toEqual([]);
  });

  it('the set-up form, with every field and error showing', async () => {
    const user = userEvent.setup();
    const { container } = inApp('/recurring/new?group=g1', <Route path="/recurring/new" element={<RecurringEditor />} />);
    await screen.findByRole('checkbox', { name: /Alex Sharma/ });
    await user.click(screen.getByRole('button', { name: 'Start repeating' }));
    await screen.findByText('Enter a description');
    expect(await problems(container)).toEqual([]);
  });

  it('the edit form, with exact amounts', async () => {
    recurringService.listRecurring.mockResolvedValue([
      shape({ splitType: 'EXACT', splitConfig: { participants: [{ userId: 'alex', value: 6000 }, { userId: 'rahul', value: 4000 }], anchorDay: 1 } }),
    ]);
    const { container } = inApp('/recurring/r1/edit', <Route path="/recurring/:id/edit" element={<RecurringEditor />} />);
    await screen.findByRole('checkbox', { name: /Alex Sharma/ });
    expect(await problems(container)).toEqual([]);
  });
});

describe('accessibility: Comments', () => {
  it('the list, the form, and a comment being edited', async () => {
    const user = userEvent.setup();
    const stored = [
      { id: 'c1', expenseId: 'e1', userId: 'alex', content: 'Great dinner!', createdAt: new Date(Date.now() - 3_600_000), updatedAt: new Date(Date.now() - 3_600_000), user: { id: 'alex', name: 'Alex Sharma' } },
      { id: 'c2', expenseId: 'e1', userId: 'rahul', content: 'Agreed', createdAt: new Date(Date.now() - 1_800_000), updatedAt: new Date(Date.now() - 1_000_000), user: { id: 'rahul', name: 'Rahul Verma' } },
    ];
    commentService.listComments.mockResolvedValue(
      stored.map((item) => ({ ...shapeComment(item, 'alex', true), createdAt: item.createdAt.toISOString(), updatedAt: item.updatedAt.toISOString() }))
    );
    const { container } = render(<CommentSection expenseId="e1" />);
    await screen.findByRole('heading', { name: /Comments/ });
    expect(await problems(container)).toEqual([]);

    await user.click(screen.getByRole('button', { name: 'Edit comment by Alex Sharma' }));
    expect(await problems(container)).toEqual([]);
  });
});

describe('accessibility: password reset', () => {
  const pages = () => (
    <Routes>
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />
    </Routes>
  );

  it('asking for a link, before and after', async () => {
    const user = userEvent.setup();
    authService.requestPasswordReset.mockResolvedValue('A link has been printed.');
    const { container } = render(<MemoryRouter initialEntries={['/forgot-password']}>{pages()}</MemoryRouter>);
    expect(await problems(container)).toEqual([]);
    await user.click(screen.getByRole('button', { name: 'Get a reset link' }));
    await screen.findByText('Enter your email');
    expect(await problems(container)).toEqual([]);
    await user.type(screen.getByLabelText('Email'), 'alex@example.com');
    await user.click(screen.getByRole('button', { name: 'Get a reset link' }));
    await screen.findByText('A link has been printed.');
    expect(await problems(container)).toEqual([]);
  });

  it('choosing a password, and a bad link', async () => {
    const { container } = render(<MemoryRouter initialEntries={[`/reset-password?token=${TOKEN}`]}>{pages()}</MemoryRouter>);
    expect(await problems(container)).toEqual([]);

    cleanup();
    const bad = render(<MemoryRouter initialEntries={['/reset-password?token=bad']}>{pages()}</MemoryRouter>);
    expect(await problems(bad.container)).toEqual([]);
  });
});