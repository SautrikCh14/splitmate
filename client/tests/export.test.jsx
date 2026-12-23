import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { Toaster } from 'sonner';
import AuthProvider from '../src/context/AuthProvider.jsx';
import ProtectedRoute from '../src/components/auth/ProtectedRoute.jsx';
import AllExpenses from '../src/pages/AllExpenses.jsx';
import Settlements from '../src/pages/Settlements.jsx';
import ExportButton from '../src/components/exports/ExportButton.jsx';
import api from '../src/services/api.js';
import * as authService from '../src/services/authService.js';
import * as groupService from '../src/services/groupService.js';
import * as expenseService from '../src/services/expenseService.js';
import * as settlementService from '../src/services/settlementService.js';
import * as exportService from '../src/services/exportService.js';
import { downloadFile, filenameFromHeader } from '../src/services/download.js';
import { getErrorMessage } from '../src/utils/apiError.js';
import { exportQuerySchema } from '../../server/src/validators/exportValidators.js';

vi.mock('../src/services/authService.js');
vi.mock('../src/services/groupService.js');
vi.mock('../src/services/expenseService.js');
vi.mock('../src/services/settlementService.js');

const realApiGet = api.get;
const alex = { id: 'alex', name: 'Alex Sharma', preferredCurrency: 'INR' };

describe('reading the file name', () => {
  it('takes it from the response header, with or without quotes, else uses the fallback', () => {
    expect(filenameFromHeader('attachment; filename="splitmate-expenses-2026-11-17.csv"', 'x.csv')).toBe('splitmate-expenses-2026-11-17.csv');
    expect(filenameFromHeader('attachment; filename=report.csv', 'x.csv')).toBe('report.csv');
    expect(filenameFromHeader(undefined, 'x.csv')).toBe('x.csv');
    expect(filenameFromHeader('inline', 'x.csv')).toBe('x.csv');
  });
});

describe('downloading a file', () => {
  let click;

  beforeEach(() => {
    click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    URL.createObjectURL = vi.fn(() => 'blob:fake');
    URL.revokeObjectURL = vi.fn();
  });

  afterEach(() => {
    api.get = realApiGet;
    click.mockRestore();
  });

  it('asks for the file as data, saves it under the server’s name, and tidies up', async () => {
    const blob = new Blob(['a,b'], { type: 'text/csv' });
    api.get = vi.fn().mockResolvedValue({ data: blob, headers: { 'content-disposition': 'attachment; filename="splitmate-expenses-2026-11-17.csv"' } });
    let saved;
    click.mockImplementation(function recordLink() {
      saved = { href: this.href, download: this.download, inDocument: document.body.contains(this) };
    });

    await downloadFile('/exports/expenses', { groupId: 'g1' }, 'fallback.csv');

    expect(api.get).toHaveBeenCalledWith('/exports/expenses', { params: { groupId: 'g1' }, responseType: 'blob' });
    expect(URL.createObjectURL).toHaveBeenCalledWith(blob);
    expect(saved).toEqual({ href: 'blob:fake', download: 'splitmate-expenses-2026-11-17.csv', inDocument: true });
    expect(document.querySelector('a[download]')).toBeNull();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:fake');
  });

  it('turns an error that arrives as a file back into a readable message', async () => {
    const body = new Blob([JSON.stringify({ message: 'That is too many rows to export at once.' })], { type: 'application/json' });
    api.get = vi.fn().mockRejectedValue(Object.assign(new Error('x'), { response: { status: 400, data: body } }));
    const error = await downloadFile('/exports/expenses', {}, 'f.csv').catch((failure) => failure);
    expect(getErrorMessage(error)).toBe('That is too many rows to export at once.');
    expect(click).not.toHaveBeenCalled();
  });

  it('copes with an error that is not readable', async () => {
    api.get = vi.fn().mockRejectedValue(Object.assign(new Error('x'), { response: { status: 500, data: new Blob(['<html>']) } }));
    const error = await downloadFile('/exports/expenses', {}, 'f.csv').catch((failure) => failure);
    expect(getErrorMessage(error)).toMatch(/something went wrong/i);
  });
});

describe('the export requests', () => {
  beforeEach(() => {
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    URL.createObjectURL = vi.fn(() => 'blob:fake');
    URL.revokeObjectURL = vi.fn();
    api.get = vi.fn().mockResolvedValue({ data: new Blob(['x']), headers: {} });
  });

  afterEach(() => {
    api.get = realApiGet;
    vi.restoreAllMocks();
  });

  it('leave out blank filters, and every request is accepted by the server’s validation', async () => {
    const { exportExpenses, exportPayments } = await vi.importActual('../src/services/exportService.js');
    await exportExpenses({ groupId: '', from: '', to: '' });
    await exportExpenses({ groupId: 'g1', from: '2026-11-01', to: '2026-11-30' });
    await exportPayments();
    await exportPayments({ groupId: 'g1' });

    const calls = api.get.mock.calls;
    expect(calls[0]).toEqual(['/exports/expenses', { params: {}, responseType: 'blob' }]);
    expect(calls[1][1].params).toEqual({ groupId: 'g1', from: '2026-11-01', to: '2026-11-30' });
    expect(calls[2][0]).toBe('/exports/settlements');
    for (const call of calls) expect(exportQuerySchema.safeParse(call[1].params).success).toBe(true);
  });
});

describe('the export button', () => {
  beforeEach(() => cleanup());

  it('shows it is working, ignores a second click, and is ready again afterwards', async () => {
    const user = userEvent.setup();
    let finish;
    const onExport = vi.fn(() => new Promise((resolve) => (finish = resolve)));
    render(<ExportButton onExport={onExport} />);

    await user.click(screen.getByRole('button', { name: 'Export CSV' }));
    expect(screen.getByRole('button', { name: 'Export CSV' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Export CSV' }));
    expect(onExport).toHaveBeenCalledTimes(1);

    finish();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Export CSV' })).not.toBeDisabled());
  });

  it('tells the person when it fails, and can be tried again', async () => {
    const user = userEvent.setup();
    const onExport = vi.fn().mockRejectedValue(Object.assign(new Error('x'), { response: { status: 400, data: { message: 'Choose one group or a shorter date range.' } } }));
    render(
      <>
        <ExportButton onExport={onExport} />
        <Toaster />
      </>
    );
    await user.click(screen.getByRole('button', { name: 'Export CSV' }));
    expect((await screen.findAllByText('Choose one group or a shorter date range.')).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Export CSV' })).not.toBeDisabled();
  });

  it('can be disabled', () => {
    render(<ExportButton disabled onExport={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Export CSV' })).toBeDisabled();
  });
});

describe('the export buttons on the pages', () => {
  const page = { expenses: [{ id: 'e1', description: 'Dinner', amount: 1000, currency: 'INR', category: 'FOOD', date: '2026-11-06', groupName: 'Goa', paidBy: { name: 'Alex' }, yourShare: 500 }], pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 } };

  function renderAt(url, element, path) {
    return render(
      <MemoryRouter initialEntries={[url]}>
        <AuthProvider>
          <Routes>
            <Route element={<ProtectedRoute />}>
              <Route path={path} element={element} />
            </Route>
          </Routes>
          <Toaster />
        </AuthProvider>
      </MemoryRouter>
    );
  }

  beforeEach(() => {
    cleanup();
    vi.resetAllMocks();
    authService.getCurrentUser.mockResolvedValue(alex);
    groupService.listGroups.mockResolvedValue([{ id: 'g1', name: 'Goa' }]);
    groupService.getGroup.mockResolvedValue({ id: 'g1', members: [] });
    expenseService.listExpenses.mockResolvedValue(page);
    settlementService.listSettlements.mockResolvedValue({ settlements: [], pagination: { page: 1, pageSize: 10, total: 0, totalPages: 1 } });
    vi.spyOn(exportService, 'exportExpenses').mockResolvedValue();
    vi.spyOn(exportService, 'exportPayments').mockResolvedValue();
  });

  it('the expenses page exports the group and dates that are showing', async () => {
    const user = userEvent.setup();
    renderAt('/expenses?group=g1&from=2026-11-01&to=2026-11-30', <AllExpenses />, '/expenses');
    await screen.findByRole('link', { name: 'Dinner' });
    await user.click(screen.getByRole('button', { name: 'Export CSV' }));
    expect(exportService.exportExpenses).toHaveBeenCalledWith({ groupId: 'g1', from: '2026-11-01', to: '2026-11-30' });
  });

  it('the expenses page exports everything when nothing is filtered, and never sends a bad date', async () => {
    const user = userEvent.setup();
    renderAt('/expenses?to=2026-99-99', <AllExpenses />, '/expenses');
    await screen.findByText('Choose a date between 2000 and 2100');
    expect(screen.getByRole('button', { name: 'Export CSV' })).toBeDisabled();

    cleanup();
    renderAt('/expenses', <AllExpenses />, '/expenses');
    await screen.findByRole('link', { name: 'Dinner' });
    await user.click(screen.getByRole('button', { name: 'Export CSV' }));
    expect(exportService.exportExpenses).toHaveBeenCalledWith({ groupId: '', from: '', to: '' });
  });

  it('the payments page exports every payment', async () => {
    const user = userEvent.setup();
    renderAt('/settlements', <Settlements />, '/settlements');
    await user.click(await screen.findByRole('button', { name: 'Export CSV' }));
    expect(exportService.exportPayments).toHaveBeenCalledTimes(1);
  });
});