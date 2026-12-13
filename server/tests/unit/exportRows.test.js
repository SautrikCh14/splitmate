import { describe, it, expect } from 'vitest';
import { buildExpensesCsv, buildSettlementsCsv } from '../../src/utils/exportRows.js';
import { CSV_BOM } from '../../src/utils/csv.js';

const lines = (csv) => csv.slice(CSV_BOM.length).split('\r\n');

const expense = (over = {}) => ({
  date: '2026-11-06',
  groupName: 'Goa Trip',
  currency: 'INR',
  description: 'Beach shack dinner',
  category: 'FOOD',
  paidByName: 'Alex',
  amount: 10000,
  splitType: 'EQUAL',
  splits: [{ name: 'Alex', amount: 3334 }, { name: 'Rahul', amount: 3333 }, { name: 'Aman', amount: 3333 }],
  notes: null,
  createdByName: 'Alex',
  ...over,
});

describe('the expenses file', () => {
  it('has a header and one row per expense, with money as exact decimals', () => {
    const rows = lines(buildExpensesCsv([expense()]));
    expect(rows[0]).toBe('Date,Group,Description,Category,Paid by,Amount,Currency,Split type,Split between,Notes,Added by');
    expect(rows[1]).toBe('2026-11-06,Goa Trip,Beach shack dinner,Food,Alex,100.00,INR,Equal,Alex: 33.34; Rahul: 33.33; Aman: 33.33,,Alex');
    expect(rows[2]).toBe('');
  });

  it('writes the amounts without any rounding, down to the paisa', () => {
    const rows = lines(buildExpensesCsv([expense({ amount: 5, splits: [{ name: 'A', amount: 5 }] }), expense({ amount: 1_000_000_000, splits: [] })]));
    expect(rows[1]).toContain(',0.05,');
    expect(rows[2]).toContain(',10000000.00,');
  });

  it('turns the stored codes into readable words, and keeps unknown ones as they are', () => {
    const rows = lines(buildExpensesCsv([expense({ category: 'ACCOMMODATION', splitType: 'SHARES' }), expense({ category: 'MYSTERY', splitType: 'ODD' })]));
    expect(rows[1]).toContain(',Accommodation,');
    expect(rows[1]).toContain(',Shares,');
    expect(rows[2]).toContain(',MYSTERY,');
  });

  it('neutralizes formulas in every text a person can type: description, notes, names and group', () => {
    const csv = buildExpensesCsv([
      expense({ description: '=HYPERLINK("http://evil.example","x")', notes: '+1 555', groupName: '@group', paidByName: '-Alex', createdByName: '=Bob', splits: [{ name: '=Eve', amount: 1 }] }),
    ]);
    const row = lines(csv)[1];
    expect(row).toContain(`"'=HYPERLINK(""http://evil.example"",""x"")"`);
    expect(row).toContain(",'+1 555,");
    expect(row).toContain(",'@group,");
    expect(row).toContain(",'-Alex,");
    expect(row).toContain(",'=Eve: 0.01,'+1 555,'=Bob");
  });

  it('is just the header when there is nothing to export', () => {
    expect(buildExpensesCsv([])).toBe(`${CSV_BOM}Date,Group,Description,Category,Paid by,Amount,Currency,Split type,Split between,Notes,Added by\r\n`);
  });
});

describe('the payments file', () => {
  const payment = (over = {}) => ({
    date: '2026-11-10',
    groupName: 'Goa Trip',
    currency: 'INR',
    paidByName: 'Rahul',
    paidToName: 'Alex',
    amount: 5000,
    paymentMethod: 'UPI',
    status: 'COMPLETED',
    notes: 'via GPay',
    ...over,
  });

  it('has a header and one row per payment', () => {
    const rows = lines(buildSettlementsCsv([payment()]));
    expect(rows[0]).toBe('Date,Group,Paid by,Paid to,Amount,Currency,Method,Status,Notes');
    expect(rows[1]).toBe('2026-11-10,Goa Trip,Rahul,Alex,50.00,INR,UPI,Completed,via GPay');
  });

  it('marks cancelled payments, so a spreadsheet does not count them by mistake', () => {
    const rows = lines(buildSettlementsCsv([payment({ status: 'VOIDED', paymentMethod: 'BANK_TRANSFER' })]));
    expect(rows[1]).toContain(',Bank transfer,Cancelled,');
  });

  it('neutralizes formulas in notes and names', () => {
    const row = lines(buildSettlementsCsv([payment({ notes: '=1+1', paidToName: '@Alex' })]))[1];
    expect(row).toContain(",'@Alex,");
    expect(row.endsWith(",'=1+1")).toBe(true);
  });
});