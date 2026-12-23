import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, cleanup, within, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import { Toaster } from 'sonner';
import AuthProvider from '../src/context/AuthProvider.jsx';
import ProtectedRoute from '../src/components/auth/ProtectedRoute.jsx';
import Recurring from '../src/pages/Recurring.jsx';
import RecurringEditor from '../src/pages/RecurringEditor.jsx';
import * as authService from '../src/services/authService.js';
import * as groupService from '../src/services/groupService.js';
import * as expenseService from '../src/services/expenseService.js';
import * as recurringService from '../src/services/recurringService.js';
import { applyGroupDefaults, emptyForm, todayIso } from '../src/utils/expenseForm.js';
import { addDays, buildRecurringPayload, describeSplit, formFromRecurring, frequencyLabel, isTooFarBack } from '../src/utils/recurringForm.js';
import { shapeRecurring } from '../../server/src/utils/recurringReport.js';
import { planSplits } from '../../server/src/utils/recurringPlan.js';
import { allocateProportionally } from '../../server/src/utils/splitMath.js';
import { addDays as serverAddDays, checkStartDate } from '../../server/src/utils/recurrence.js';
import { createRecurringSchema, updateRecurringSchema } from '../../server/src/validators/recurringValidators.js';

vi.mock('../src/services/authService.js');
vi.mock('../src/services/groupService.js');
vi.mock('../src/services/expenseService.js');
vi.mock('../src/services/recurringService.js');

const apiError = (status, data) => Object.assign(new Error('x'), { response: { status, data } });
const networkError = () => Object.assign(new Error('Network Error'), { request: {} });

const alexUser = { id: 'alex', name: 'Alex Sharma', preferredCurrency: 'INR' };
const members = [
  { userId: 'alex', name: 'Alex Sharma' },
  { userId: 'rahul', name: 'Rahul Verma' },
  { userId: 'aman', name: 'Aman Gupta' },
];
const group = { id: 'g1', name: 'Flat', currency: 'INR', members };
const names = new Map(members.map((m) => [m.userId, m.name]));
const groups = new Map([['g1', { name: 'Flat', currency: 'INR' }]]);

const itemRow = (over = {}) => ({
  id: 'r1', groupId: 'g1', description: 'Rent', amount: 10000, category: 'UTILITIES', splitType: 'EQUAL', frequency: 'MONTHLY',
  nextDueDate: '2027-01-01', endDate: null, lastGeneratedAt: null, isActive: true, createdById: 'alex', paidById: 'alex',
  splitConfig: { participants: members.map((m) => ({ userId: m.userId })), anchorDay: 1 }, ...over,
});
const shape = (over = {}, viewer = 'alex', role = 'OWNER') =>
  shapeRecurring(itemRow(over), { groups, names, roles: new Map([['g1', role]]), viewerId: viewer });

describe('helpers', () => {
  it('names frequencies and describes splits', () => {
    expect(frequencyLabel('MONTHLY')).toBe('Every month');
    expect(frequencyLabel('DAILY')).toBe('Every day');
    expect(describeSplit(shape())).toBe('Split equally between 3 people');
    expect(describeSplit(shape({ splitType: 'SHARES', splitConfig: { participants: [{ userId: 'alex', value: 1 }], anchorDay: 1 } }))).toBe('Split by shares between 1 person');
  });

  it('adds days exactly as the server does (2,000 random cases)', () => {
    let state = 11;
    const next = () => ((state = (state * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (let run = 0; run < 2000; run += 1) {
      const date = `${2000 + Math.floor(next() * 99)}-${String(1 + Math.floor(next() * 12)).padStart(2, '0')}-${String(1 + Math.floor(next() * 28)).padStart(2, '0')}`;
      const count = Math.floor(next() * 800) - 400;
      expect(addDays(date, count)).toBe(serverAddDays(date, count));
    }
  });

  it('refuses the same too-old dates as the server (2,000 random cases)', () => {
    let state = 77;
    const next = () => ((state = (state * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (let run = 0; run < 2000; run += 1) {
      const today = `2026-${String(1 + Math.floor(next() * 12)).padStart(2, '0')}-${String(1 + Math.floor(next() * 28)).padStart(2, '0')}`;
      const date = serverAddDays(today, Math.floor(next() * 90) - 60);
      expect(isTooFarBack(date, today), `${date} vs ${today}`).toBe(checkStartDate(date, today) !== null);
    }
  });
});

describe('building the request', () => {
  const readyForm = (over = {}) => ({
    ...applyGroupDefaults(emptyForm('g1'), members, 'alex'),
    description: 'Rent',
    amount: '100',
    date: '2026-12-15',
    ...over,
  });
  const today = '2026-12-15';
  const options = { editing: false, frequency: 'MONTHLY', endDate: '', today, originalDate: undefined };

  it('builds a request the server accepts, for creating and for editing', () => {
    const created = buildRecurringPayload(readyForm(), members, options);
    expect(created.payload).toEqual({
      groupId: 'g1', description: 'Rent', amount: 10000, paidById: 'alex', category: 'OTHER', splitType: 'EQUAL',
      participants: [{ userId: 'alex' }, { userId: 'rahul' }, { userId: 'aman' }], frequency: 'MONTHLY', startDate: '2026-12-15', endDate: null,
    });
    expect(createRecurringSchema.safeParse(created.payload).success).toBe(true);

    const edited = buildRecurringPayload(readyForm(), members, { ...options, editing: true, endDate: '2027-06-01', originalDate: '2026-12-15' });
    expect(edited.payload).not.toHaveProperty('groupId');
    expect(edited.payload).toMatchObject({ nextDueDate: '2026-12-15', endDate: '2027-06-01' });
    expect(updateRecurringSchema.safeParse(edited.payload).success).toBe(true);
  });

  it('says what is wrong with the schedule', () => {
    expect(buildRecurringPayload(readyForm(), members, { ...options, frequency: '' }).errors.frequency).toBe('Choose how often it repeats');
    expect(buildRecurringPayload(readyForm(), members, { ...options, endDate: '2026-12-01' }).errors.endDate).toBe('The end date must not be before the first date');
    expect(buildRecurringPayload(readyForm({ date: '2026-10-01' }), members, options).errors.date).toBe('The first date can be at most 31 days in the past');
    expect(buildRecurringPayload(readyForm({ date: '2026-11-14' }), members, options).ok).toBe(true);
    expect(buildRecurringPayload(readyForm({ date: '2026-11-13' }), members, options).ok).toBe(false);
  });

  it('lets an unchanged old next date through when editing, but not a newly chosen one', () => {
    const edit = { ...options, editing: true, originalDate: '2026-09-01' };
    expect(buildRecurringPayload(readyForm({ date: '2026-09-01' }), members, edit).ok).toBe(true);
    expect(buildRecurringPayload(readyForm({ date: '2026-09-02' }), members, edit).errors.date).toBe('The next date can be at most 31 days in the past');
  });

  it('keeps the expense checks: a missing description, a bad amount, nobody in the split', () => {
    const errors = buildRecurringPayload(readyForm({ description: '', amount: 'abc', selected: {} }), members, options).errors;
    expect(Object.keys(errors).sort()).toEqual(['amount', 'description', 'participants']);
  });
});

describe('loading a saved recurring expense into the form and back', () => {
  it('gives the same request back, for every split method (800 random ones)', () => {
    let state = 2026;
    const next = () => ((state = (state * 1664525 + 1013904223) >>> 0) / 4294967296);
    const int = (low, high) => low + Math.floor(next() * (high - low + 1));
    const people = ['u0', 'u1', 'u2', 'u3', 'u4'].map((userId) => ({ userId, name: userId.toUpperCase() }));
    const allNames = new Map(people.map((p) => [p.userId, p.name]));

    for (let run = 0; run < 800; run += 1) {
      const chosen = people.filter(() => next() < 0.65);
      const participantsIds = chosen.length > 0 ? chosen : [people[0]];
      const amount = int(1, 5_000_000);
      const splitType = ['EQUAL', 'EXACT', 'PERCENTAGE', 'SHARES'][int(0, 3)];
      let values = participantsIds.map(() => undefined);
      if (splitType === 'EXACT') values = allocateProportionally(amount, participantsIds.map(() => int(1, 9)));
      if (splitType === 'PERCENTAGE') values = allocateProportionally(10_000, participantsIds.map(() => int(1, 9)));
      if (splitType === 'SHARES') values = participantsIds.map(() => int(1, 20));
      const participants = participantsIds.map((p, i) => ({ userId: p.userId, ...(values[i] !== undefined && { value: values[i] }) }));

      const row = itemRow({
        groupId: 'g1', amount, splitType, paidById: people[int(0, 4)].userId, frequency: ['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'][int(0, 3)],
        nextDueDate: '2027-02-10', endDate: next() < 0.4 ? '2028-02-10' : null, splitConfig: { participants, anchorDay: 10 },
      });
      const item = shapeRecurring(row, { groups, names: allNames, roles: new Map([['g1', 'OWNER']]), viewerId: 'u0' });
      const form = formFromRecurring(item);
      const result = buildRecurringPayload(form, people, { editing: true, frequency: item.frequency, endDate: item.endDate ?? '', today: '2027-02-10', originalDate: item.nextDueDate });

      expect(result.ok, JSON.stringify(result.errors)).toBe(true);
      expect(result.payload.amount).toBe(amount);
      expect(result.payload.participants).toEqual(participants);
      expect(result.payload.nextDueDate).toBe('2027-02-10');
      expect(result.payload.endDate).toBe(item.endDate);
      expect(updateRecurringSchema.safeParse(result.payload).success).toBe(true);
      expect(planSplits({ memberIds: people.map((p) => p.userId), paidById: result.payload.paidById, participants: result.payload.participants, amount, splitType }).errors).toBeUndefined();
    }
  });
});

function Where() {
  const { pathname } = useLocation();
  return <p data-testid="where">{pathname}</p>;
}

function renderAt(url) {
  authService.getCurrentUser.mockResolvedValue(alexUser);
  return render(
    <MemoryRouter initialEntries={[url]}>
      <AuthProvider>
        <Routes>
          <Route element={<ProtectedRoute />}>
            <Route path="/recurring" element={<Recurring />} />
            <Route path="/recurring/new" element={<RecurringEditor />} />
            <Route path="/recurring/:id/edit" element={<RecurringEditor />} />
          </Route>
          <Route path="/login" element={<p>Login page</p>} />
        </Routes>
        <Where />
        <Toaster />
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
  recurringService.listRecurring.mockResolvedValue([shape()]);
});

describe('the Recurring page', () => {
  const full = () => [
    shape({}, 'alex'),
    shape({ id: 'r2', description: 'Gym', isActive: false, splitConfig: { participants: [{ userId: 'alex' }], anchorDay: 1, pausedReason: 'Someone in the split has left the group' } }),
    shape({ id: 'r3', description: 'Old plan', isActive: false, endDate: '2026-10-01', nextDueDate: '2026-11-01' }),
    shape({ id: 'r4', description: 'Netflix', createdById: 'rahul', paidById: 'rahul' }, 'alex', 'MEMBER'),
  ];

  it('shows each one with its status, schedule, payer and split', async () => {
    recurringService.listRecurring.mockResolvedValue(full());
    renderAt('/recurring');
    const rent = await screen.findByRole('article', { name: 'Rent' });
    expect(rent).toHaveTextContent('Flat · Every month');
    expect(rent).toHaveTextContent('Active');
    expect(rent).toHaveTextContent('₹100.00');
    expect(rent).toHaveTextContent('Next: 1 Jan 2027');
    expect(rent).toHaveTextContent('Then 1 Feb 2027, 1 Mar 2027');
    expect(rent).toHaveTextContent('Paid by: Alex Sharma');
    expect(rent).toHaveTextContent('Split equally between 3 people');
    expect(screen.getByRole('article', { name: 'Old plan' })).toHaveTextContent('Finished');
  });

  it('explains why one paused itself', async () => {
    recurringService.listRecurring.mockResolvedValue(full());
    renderAt('/recurring');
    const gym = await screen.findByRole('article', { name: 'Gym' });
    expect(gym).toHaveTextContent('Paused');
    expect(within(gym).getByRole('note')).toHaveTextContent('Paused automatically: Someone in the split has left the group.');
    expect(gym).not.toHaveTextContent('Next:');
  });

  it('offers the right buttons for each state, and none to people who may not change it', async () => {
    recurringService.listRecurring.mockResolvedValue(full());
    renderAt('/recurring');
    await screen.findByRole('article', { name: 'Rent' });
    expect(screen.getByRole('button', { name: 'Pause Rent' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Resume Rent' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Resume Gym' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Pause Gym' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Resume Old plan' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Edit Rent' })).toHaveAttribute('href', '/recurring/r1/edit');
    const others = screen.getByRole('article', { name: 'Netflix' });
    expect(within(others).queryByRole('button')).toBeNull();
    expect(within(others).queryByRole('link')).toBeNull();
  });

  it('pauses, then shows the new list', async () => {
    const user = userEvent.setup();
    recurringService.pauseRecurring.mockResolvedValue({});
    renderAt('/recurring');
    await user.click(await screen.findByRole('button', { name: 'Pause Rent' }));
    await waitFor(() => expect(recurringService.pauseRecurring).toHaveBeenCalledWith('r1'));
    await waitFor(() => expect(recurringService.listRecurring).toHaveBeenCalledTimes(2));
    expect((await screen.findAllByText('Paused “Rent”')).length).toBeGreaterThan(0);
  });

  it('resumes, and shows the server’s reason if it refuses', async () => {
    const user = userEvent.setup();
    recurringService.listRecurring.mockResolvedValue(full());
    recurringService.resumeRecurring.mockRejectedValue(apiError(409, { message: 'It cannot restart yet. Someone in the split has left the group. Edit it first.' }));
    renderAt('/recurring');
    await user.click(await screen.findByRole('button', { name: 'Resume Gym' }));
    expect((await screen.findAllByText(/cannot restart yet/)).length).toBeGreaterThan(0);
    expect(recurringService.listRecurring).toHaveBeenCalledTimes(1);
  });

  it('asks before deleting, then deletes, and says the expenses it made stay', async () => {
    const user = userEvent.setup();
    recurringService.deleteRecurring.mockResolvedValue();
    renderAt('/recurring');
    await user.click(await screen.findByRole('button', { name: 'Delete Rent' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('Delete Rent?')).toBeTruthy();
    expect(within(dialog).getByText(/already added to the group stay exactly as they are/)).toBeTruthy();
    expect(recurringService.deleteRecurring).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Delete recurring expense' }));
    await waitFor(() => expect(recurringService.deleteRecurring).toHaveBeenCalledWith('r1'));
    await waitFor(() => expect(recurringService.listRecurring).toHaveBeenCalledTimes(2));
  });

  it('has an empty state with a way to start, and a retry after a failure', async () => {
    const user = userEvent.setup();
    recurringService.listRecurring.mockResolvedValue([]);
    renderAt('/recurring');
    expect(await screen.findByText('No recurring expenses yet')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Set one up' })).toHaveAttribute('href', '/recurring/new');
    expect(screen.getByRole('link', { name: /new recurring expense/i })).toHaveAttribute('href', '/recurring/new');

    cleanup();
    recurringService.listRecurring.mockRejectedValueOnce(networkError()).mockResolvedValueOnce([shape()]);
    renderAt('/recurring');
    expect(await screen.findByRole('alert')).toHaveTextContent(/cannot reach the server/i);
    await user.click(screen.getByRole('button', { name: /try again/i }));
    expect(await screen.findByRole('article', { name: 'Rent' })).toBeTruthy();
  });
});

describe('setting one up', () => {
  const dateField = () => screen.getByLabelText('First date');
  const amountField = () => screen.getByLabelText(/^Amount/);

  async function ready() {
    renderAt('/recurring/new?group=g1');
    await screen.findByRole('checkbox', { name: /Alex Sharma/ });
  }

  it('starts with the group chosen, everyone in the split, you as the payer, monthly, starting today', async () => {
    await ready();
    expect(screen.getByLabelText('Group')).toHaveValue('g1');
    expect(screen.getByLabelText('Paid by')).toHaveValue('alex');
    expect(screen.getByLabelText('Repeats')).toHaveValue('MONTHLY');
    expect(dateField()).toHaveValue(todayIso());
    expect(screen.getByLabelText('Ends on (optional)')).toHaveValue('');
    for (const name of [/Alex Sharma/, /Rahul Verma/, /Aman Gupta/]) expect(screen.getByRole('checkbox', { name })).toBeChecked();
  });

  it('shows the live split preview as the amount is typed', async () => {
    const user = userEvent.setup();
    await ready();
    await user.type(amountField(), '100');
    await waitFor(() => expect(expenseService.previewExpense).toHaveBeenCalled(), { timeout: 3000 });
    expect(expenseService.previewExpense.mock.calls.at(-1)[0]).toMatchObject({ amount: 10000, splitType: 'EQUAL', date: todayIso() });
  });

  it('sends exactly the right request, checked against the server’s validation, then returns to the list', async () => {
    const user = userEvent.setup();
    recurringService.createRecurring.mockResolvedValue({});
    await ready();
    await user.type(screen.getByLabelText('Description'), '  Rent ');
    await user.type(amountField(), '1500.50');
    await user.selectOptions(screen.getByLabelText('Repeats'), 'WEEKLY');
    await user.selectOptions(screen.getByLabelText('Category'), 'UTILITIES');
    fireEvent.change(screen.getByLabelText('Ends on (optional)'), { target: { value: addDays(todayIso(), 90) } });
    await user.click(screen.getByRole('button', { name: 'Start repeating' }));

    await waitFor(() => expect(recurringService.createRecurring).toHaveBeenCalledTimes(1));
    const sent = recurringService.createRecurring.mock.calls[0][0];
    expect(sent).toEqual({
      groupId: 'g1', description: 'Rent', amount: 150050, paidById: 'alex', category: 'UTILITIES', splitType: 'EQUAL',
      participants: [{ userId: 'alex' }, { userId: 'rahul' }, { userId: 'aman' }], frequency: 'WEEKLY', startDate: todayIso(), endDate: addDays(todayIso(), 90),
    });
    expect(createRecurringSchema.safeParse(sent).success).toBe(true);
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/recurring'));
    expect((await screen.findAllByText('“Rent” will now repeat')).length).toBeGreaterThan(0);
  });

  it('sends exact, percentage and share values in the units the server expects', async () => {
    const user = userEvent.setup();
    recurringService.createRecurring.mockResolvedValue({});
    await ready();
    await user.type(screen.getByLabelText('Description'), 'Wifi');
    await user.type(amountField(), '100');
    await user.click(screen.getByRole('radio', { name: 'Percentage' }));
    await user.type(screen.getByLabelText('Alex Sharma percentage'), '50');
    await user.type(screen.getByLabelText('Rahul Verma percentage'), '30.5');
    await user.type(screen.getByLabelText('Aman Gupta percentage'), '19.5');
    await user.click(screen.getByRole('button', { name: 'Start repeating' }));
    await waitFor(() => expect(recurringService.createRecurring).toHaveBeenCalled());
    const sent = recurringService.createRecurring.mock.calls[0][0];
    expect(sent.participants).toEqual([{ userId: 'alex', value: 5000 }, { userId: 'rahul', value: 3050 }, { userId: 'aman', value: 1950 }]);
    expect(createRecurringSchema.safeParse(sent).success).toBe(true);
  });

  it('checks the schedule before sending anything', async () => {
    const user = userEvent.setup();
    await ready();
    await user.click(screen.getByRole('button', { name: 'Start repeating' }));
    expect(await screen.findByText('Enter a description')).toBeTruthy();

    await user.type(screen.getByLabelText('Description'), 'Rent');
    await user.type(amountField(), '100');
    fireEvent.change(dateField(), { target: { value: addDays(todayIso(), -40) } });
    await user.click(screen.getByRole('button', { name: 'Start repeating' }));
    expect(await screen.findByText('The first date can be at most 31 days in the past')).toBeTruthy();

    fireEvent.change(dateField(), { target: { value: todayIso() } });
    fireEvent.change(screen.getByLabelText('Ends on (optional)'), { target: { value: addDays(todayIso(), -1) } });
    await user.click(screen.getByRole('button', { name: 'Start repeating' }));
    expect(await screen.findByText('The end date must not be before the first date')).toBeTruthy();
    expect(recurringService.createRecurring).not.toHaveBeenCalled();
  });

  it('shows the server’s objections beside the right fields, and a banner for a network failure', async () => {
    const user = userEvent.setup();
    recurringService.createRecurring
      .mockRejectedValueOnce(apiError(400, { message: 'x', errors: { startDate: 'The first date can be at most 31 days in the past' } }))
      .mockRejectedValueOnce(apiError(400, { message: 'x', errors: { split: 'The amounts add up to 99.50, which is 0.50 short of the total of 100.00' } }))
      .mockRejectedValueOnce(networkError());
    await ready();
    await user.type(screen.getByLabelText('Description'), 'Rent');
    await user.type(amountField(), '100');

    await user.click(screen.getByRole('button', { name: 'Start repeating' }));
    expect(await screen.findByText('The first date can be at most 31 days in the past')).toBeTruthy();
    expect(dateField()).toHaveAttribute('aria-invalid', 'true');

    await user.click(screen.getByRole('button', { name: 'Start repeating' }));
    expect(await screen.findByText(/0.50 short of the total/)).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Start repeating' }));
    expect(await screen.findByText(/cannot reach the server/i)).toBeTruthy();
    expect(screen.getByLabelText('Description')).toHaveValue('Rent');
  });

  it('cannot be submitted twice at once', async () => {
    const user = userEvent.setup();
    let finish;
    recurringService.createRecurring.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    await ready();
    await user.type(screen.getByLabelText('Description'), 'Rent');
    await user.type(amountField(), '100');
    await user.click(screen.getByRole('button', { name: 'Start repeating' }));
    const button = screen.getByRole('button', { name: 'Start repeating' });
    expect(button).toBeDisabled();
    fireEvent.submit(button.closest('form'));
    expect(recurringService.createRecurring).toHaveBeenCalledTimes(1);
    finish({});
  });

  it('sends people without groups to create one', async () => {
    groupService.listGroups.mockResolvedValue([]);
    renderAt('/recurring/new');
    expect(await screen.findByText('Create a group first')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Create a group' })).toHaveAttribute('href', '/groups/new');
  });
});

describe('access', () => {
  it('is locked behind login', async () => {
    authService.getCurrentUser.mockRejectedValue(apiError(401, {}));
    render(
      <MemoryRouter initialEntries={['/recurring/new']}>
        <AuthProvider>
          <Routes>
            <Route element={<ProtectedRoute />}>
              <Route path="/recurring/new" element={<RecurringEditor />} />
            </Route>
            <Route path="/login" element={<p>Login page</p>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    );
    expect(await screen.findByText('Login page')).toBeTruthy();
    expect(groupService.listGroups).not.toHaveBeenCalled();
  });
});

describe('changing one', () => {
  it('opens with everything filled in, the group locked, and the date called "Next date"', async () => {
    recurringService.listRecurring.mockResolvedValue([
      shape({ splitType: 'EXACT', amount: 10000, splitConfig: { participants: [{ userId: 'alex', value: 6000 }, { userId: 'rahul', value: 4000 }], anchorDay: 1 }, endDate: '2027-12-01' }),
    ]);
    renderAt('/recurring/r1/edit');
    await screen.findByRole('checkbox', { name: /Alex Sharma/ });
    expect(screen.getByLabelText('Group')).toBeDisabled();
    expect(screen.getByLabelText('Description')).toHaveValue('Rent');
    expect(screen.getByLabelText(/^Amount/)).toHaveValue('100.00');
    expect(screen.getByLabelText('Next date')).toHaveValue('2027-01-01');
    expect(screen.getByLabelText('Ends on (optional)')).toHaveValue('2027-12-01');
    expect(screen.getByRole('radio', { name: 'Exact amounts' })).toBeChecked();
    expect(screen.getByLabelText('Alex Sharma amount')).toHaveValue('60.00');
    expect(screen.getByLabelText('Rahul Verma amount')).toHaveValue('40.00');
    expect(screen.getByRole('checkbox', { name: /Aman Gupta/ })).not.toBeChecked();
  });

  it('saves the change without a group, checked against the server’s validation', async () => {
    const user = userEvent.setup();
    recurringService.updateRecurring.mockResolvedValue({});
    renderAt('/recurring/r1/edit');
    await screen.findByRole('checkbox', { name: /Alex Sharma/ });
    await user.clear(screen.getByLabelText(/^Amount/));
    await user.type(screen.getByLabelText(/^Amount/), '120');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(recurringService.updateRecurring).toHaveBeenCalledTimes(1));
    const [id, sent] = recurringService.updateRecurring.mock.calls[0];
    expect(id).toBe('r1');
    expect(sent).not.toHaveProperty('groupId');
    expect(sent).toMatchObject({ description: 'Rent', amount: 12000, frequency: 'MONTHLY', nextDueDate: '2027-01-01', endDate: null });
    expect(updateRecurringSchema.safeParse(sent).success).toBe(true);
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/recurring'));
  });

  it('accepts an old next date that was already saved, because the server does too', async () => {
    const user = userEvent.setup();
    recurringService.updateRecurring.mockResolvedValue({});
    recurringService.listRecurring.mockResolvedValue([shape({ nextDueDate: addDays(todayIso(), -90) })]);
    renderAt('/recurring/r1/edit');
    await screen.findByRole('checkbox', { name: /Alex Sharma/ });
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(recurringService.updateRecurring).toHaveBeenCalled());
  });

  it('says so when it cannot be found, or when the person may not change it', async () => {
    renderAt('/recurring/nope/edit');
    expect(await screen.findByText('We couldn’t find that recurring expense')).toBeTruthy();

    cleanup();
    recurringService.listRecurring.mockResolvedValue([shape({ createdById: 'rahul' }, 'alex', 'MEMBER')]);
    renderAt('/recurring/r1/edit');
    expect(await screen.findByText('You can’t change this one')).toBeTruthy();
    expect(screen.queryByLabelText('Description')).toBeNull();
  });
});