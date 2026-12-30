import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import AuthProvider from '../src/context/AuthProvider.jsx';
import ProtectedRoute from '../src/components/auth/ProtectedRoute.jsx';
import Dashboard from '../src/pages/Dashboard.jsx';
import * as authService from '../src/services/authService.js';
import * as balanceService from '../src/services/balanceService.js';
import * as groupService from '../src/services/groupService.js';
import * as expenseService from '../src/services/expenseService.js';
import * as analyticsService from '../src/services/analyticsService.js';
import * as activityService from '../src/services/activityService.js';

vi.mock('../src/services/authService.js');
vi.mock('../src/services/balanceService.js');
vi.mock('../src/services/groupService.js');
vi.mock('../src/services/expenseService.js');
vi.mock('../src/services/analyticsService.js');
vi.mock('../src/services/activityService.js');
vi.mock('../src/components/dashboard/BalanceSummary.jsx', () => ({ default: () => <p>balance summary</p> }));
vi.mock('../src/components/dashboard/SpendingCharts.jsx', () => ({ default: () => <p>spending charts</p> }));
vi.mock('../src/components/dashboard/RecentTransactions.jsx', () => ({ default: () => <p>recent transactions</p> }));
vi.mock('../src/components/dashboard/OutstandingBalances.jsx', () => ({ default: () => <p>outstanding balances</p> }));
vi.mock('../src/components/dashboard/MyGroups.jsx', () => ({ default: () => <p>my groups</p> }));

const networkError = () => Object.assign(new Error('Network Error'), { request: {} });
const alex = { id: 'alex', name: 'Alex Sharma', preferredCurrency: 'INR' };
const now = Date.now();

const activities = [
  { id: 'a1', action: 'EXPENSE_ADDED', description: 'Beach shack dinner added', createdAt: new Date(now - 3_600_000).toISOString(), groupId: 'g1', groupName: 'Goa Trip', metadata: { expenseId: 'e1' }, actor: { id: 'rahul', name: 'Rahul Verma' } },
  { id: 'a2', action: 'SETTLEMENT_RECORDED', description: 'Rahul paid Alex', createdAt: new Date(now - 7_200_000).toISOString(), groupId: 'g1', groupName: 'Goa Trip', metadata: {}, actor: { id: 'rahul', name: 'Rahul Verma' } },
];

function renderDashboard() {
  authService.getCurrentUser.mockResolvedValue(alex);
  return render(
    <MemoryRouter initialEntries={['/dashboard']}>
      <AuthProvider>
        <Routes>
          <Route element={<ProtectedRoute />}>
            <Route path="/dashboard" element={<Dashboard />} />
          </Route>
        </Routes>
      </AuthProvider>
    </MemoryRouter>
  );
}

beforeEach(() => {
  cleanup();
  vi.resetAllMocks();
  balanceService.getUserSummary.mockResolvedValue({ groups: [] });
  groupService.listGroups.mockResolvedValue([{ id: 'g1', name: 'Goa Trip' }]);
  expenseService.listExpenses.mockResolvedValue({ expenses: [], pagination: { page: 1, pageSize: 5, total: 0, totalPages: 1 } });
  analyticsService.getAnalytics.mockResolvedValue({ months: [], categories: [], members: [] });
  activityService.listActivity.mockResolvedValue({ activities, pagination: { page: 1, pageSize: 6, total: 2, totalPages: 1 } });
});

describe('the dashboard’s recent activity', () => {
  it('asks for the six newest events and shows them, linking to what happened', async () => {
    renderDashboard();
    expect(await screen.findByText('Beach shack dinner added')).toBeTruthy();
    expect(activityService.listActivity).toHaveBeenCalledWith({ page: 1, pageSize: 6 });
    expect(screen.getByRole('heading', { name: /recent activity/i })).toBeTruthy();
    expect(screen.getByRole('link', { name: /Beach shack dinner added/ })).toHaveAttribute('href', '/expenses/e1');
    expect(screen.getByRole('link', { name: /Rahul paid Alex/ })).toHaveAttribute('href', '/settlements');
  });

  it('says so, and offers a retry, when the activity cannot be loaded, without hiding the rest of the dashboard', async () => {
    const user = userEvent.setup();
    activityService.listActivity.mockRejectedValueOnce(networkError()).mockResolvedValueOnce({ activities, pagination: {} });
    renderDashboard();

    expect(await screen.findByText('We couldn’t load recent activity')).toBeTruthy();
    expect(screen.getByText('my groups')).toBeTruthy();
    expect(screen.getByText('spending charts')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: /try again/i }));
    expect(await screen.findByText('Beach shack dinner added')).toBeTruthy();
    expect(activityService.listActivity).toHaveBeenCalledTimes(2);
  });
});