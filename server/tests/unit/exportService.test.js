import { describe, it, expect, vi, beforeEach } from 'vitest';
import { CSV_BOM } from '../../src/utils/csv.js';

const db = { memberships: [], expenses: [], settlements: [], users: [] };
const inScope = (where, row) => where.groupId.in.includes(row.groupId);
const inRange = (where, row) => (!where.date?.gte || row.date >= where.date.gte) && (!where.date?.lte || row.date <= where.date.lte);

vi.mock('../../src/config/db.js', () => ({
  prisma: {
    groupMember: { findMany: async ({ where }) => db.memberships.filter((m) => m.userId === where.userId).map((m) => ({ group: m.group })) },
    expense: { findMany: async ({ where, take }) => db.expenses.filter((r) => inScope(where, r) && inRange(where, r)).slice(0, take) },
    settlement: { findMany: async ({ where, take }) => db.settlements.filter((r) => inScope(where, r) && inRange(where, r)).slice(0, take) },
    user: { findMany: async ({ where }) => db.users.filter((u) => where.id.in.includes(u.id)) },
  },
}));

const { EXPORT_MAX_ROWS, exportExpenses, exportSettlements } = await import('../../src/services/exportService.js');

const day = (iso) => new Date(`${iso}T00:00:00.000Z`);
const expense = (over = {}) => ({
  groupId: 'g1', description: 'Dinner', amount: 10000, date: day('2026-11-06'), category: 'FOOD', splitType: 'EQUAL', notes: null,
  paidById: 'alex', createdById: 'alex', splits: [{ userId: 'alex', amount: 5000 }, { userId: 'rahul', amount: 5000 }], ...over,
});
const rows = (csv) => csv.slice(CSV_BOM.length).split('\r\n');
const alex = { id: 'alex' };

beforeEach(() => {
  db.memberships = [
    { userId: 'alex', group: { id: 'g1', name: 'Goa', currency: 'INR' } },
    { userId: 'alex', group: { id: 'g2', name: 'US Trip', currency: 'USD' } },
    { userId: 'eve', group: { id: 'g3', name: 'Private', currency: 'INR' } },
  ];
  db.users = [{ id: 'alex', name: 'Alex' }, { id: 'rahul', name: 'Rahul' }, { id: 'eve', name: 'Eve' }];
  db.expenses = [
    expense(),
    expense({ groupId: 'g2', description: 'Souvenirs', date: day('2026-12-01') }),
    expense({ groupId: 'g3', description: 'Secret', paidById: 'eve', createdById: 'eve', splits: [{ userId: 'eve', amount: 10000 }] }),
  ];
  db.settlements = [
    { groupId: 'g1', paidById: 'rahul', paidToId: 'alex', amount: 5000, paymentMethod: 'UPI', status: 'COMPLETED', date: day('2026-11-10'), notes: null },
    { groupId: 'g3', paidById: 'eve', paidToId: 'eve', amount: 1, paymentMethod: 'CASH', status: 'COMPLETED', date: day('2026-11-10'), notes: null },
  ];
});

describe('exporting expenses', () => {
  it('includes every group the person is in, with names and each group’s currency, and nobody else’s group', async () => {
    const { csv, filename } = await exportExpenses(alex, {});
    const lines = rows(csv);
    expect(lines).toHaveLength(4);
    expect(lines[1]).toBe('2026-11-06,Goa,Dinner,Food,Alex,100.00,INR,Equal,Alex: 50.00; Rahul: 50.00,,Alex');
    expect(lines[2]).toContain('US Trip');
    expect(lines[2]).toContain(',USD,');
    expect(csv).not.toContain('Secret');
    expect(filename).toMatch(/^splitmate-expenses-\d{4}-\d{2}-\d{2}\.csv$/);
  });

  it('can be narrowed to one group, or to a date range with both ends included', async () => {
    expect(rows((await exportExpenses(alex, { groupId: 'g2' })).csv)).toHaveLength(3);
    const ranged = await exportExpenses(alex, { from: '2026-11-06', to: '2026-11-30' });
    expect(rows(ranged.csv)).toHaveLength(3);
    expect(ranged.csv).toContain('Dinner');
    expect(ranged.csv).not.toContain('Souvenirs');
  });

  it('says another person’s group does not exist', async () => {
    await expect(exportExpenses(alex, { groupId: 'g3' })).rejects.toMatchObject({ status: 404 });
    await expect(exportExpenses(alex, { groupId: 'nope' })).rejects.toMatchObject({ status: 404 });
  });

  it('names people who are gone, and exports just the header for someone with nothing', async () => {
    db.expenses = [expense({ paidById: 'ghost', createdById: 'ghost', splits: [{ userId: 'ghost', amount: 10000 }] })];
    expect(rows((await exportExpenses(alex, {})).csv)[1]).toContain('Former member');
    expect(rows((await exportExpenses({ id: 'nobody' }, {})).csv)).toHaveLength(2);
  });

  it('refuses an export that is too large instead of building it', async () => {
    db.expenses = Array.from({ length: EXPORT_MAX_ROWS + 1 }, () => expense());
    await expect(exportExpenses(alex, {})).rejects.toMatchObject({ status: 400, message: expect.stringContaining('too many rows') });
    db.expenses = Array.from({ length: EXPORT_MAX_ROWS }, () => expense());
    expect(rows((await exportExpenses(alex, {})).csv)).toHaveLength(EXPORT_MAX_ROWS + 2);
  });
});

describe('exporting payments', () => {
  it('lists the payments in the person’s groups, and nobody else’s', async () => {
    const { csv, filename } = await exportSettlements(alex, {});
    const lines = rows(csv);
    expect(lines).toHaveLength(3);
    expect(lines[1]).toBe('2026-11-10,Goa,Rahul,Alex,50.00,INR,UPI,Completed,');
    expect(filename).toMatch(/^splitmate-payments-/);
  });

  it('says another person’s group does not exist', async () => {
    await expect(exportSettlements(alex, { groupId: 'g3' })).rejects.toMatchObject({ status: 404 });
  });
});