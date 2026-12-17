import { describe, it, expect } from 'vitest';
import { recurringStatus, shapeRecurring } from '../../src/utils/recurringReport.js';

const groups = new Map([['g1', { name: 'Flat', currency: 'INR' }]]);
const names = new Map([['alex', 'Alex'], ['rahul', 'Rahul']]);
const row = (over = {}) => ({
  id: 'r1', groupId: 'g1', description: 'Rent', amount: 10000, category: 'UTILITIES', splitType: 'EQUAL', frequency: 'MONTHLY',
  nextDueDate: '2026-12-01', endDate: null, lastGeneratedAt: null, isActive: true, createdById: 'alex', paidById: 'alex',
  splitConfig: { participants: [{ userId: 'alex' }, { userId: 'rahul', value: 3 }], anchorDay: 1 }, ...over,
});
const context = (viewerId, role = 'MEMBER') => ({ groups, names, roles: new Map([['g1', role]]), viewerId });

describe('status', () => {
  it('is active while running, finished once past the end date, and otherwise paused', () => {
    expect(recurringStatus(row())).toBe('ACTIVE');
    expect(recurringStatus(row({ isActive: false }))).toBe('PAUSED');
    expect(recurringStatus(row({ isActive: false, endDate: '2026-11-01', nextDueDate: '2026-12-01' }))).toBe('FINISHED');
    expect(recurringStatus(row({ isActive: false, endDate: '2027-01-01', nextDueDate: '2026-12-01' }))).toBe('PAUSED');
  });
});

describe('shaping', () => {
  it('names everyone, and lists the next three dates while running', () => {
    const shaped = shapeRecurring(row(), context('alex'));
    expect(shaped).toMatchObject({
      groupName: 'Flat',
      currency: 'INR',
      status: 'ACTIVE',
      paidBy: { id: 'alex', name: 'Alex' },
      participants: [{ userId: 'alex', name: 'Alex', value: null }, { userId: 'rahul', name: 'Rahul', value: 3 }],
      upcoming: ['2026-12-01', '2027-01-01', '2027-02-01'],
    });
  });

  it('shows no upcoming dates when paused or finished, and gives the reason for a pause', () => {
    const paused = shapeRecurring(row({ isActive: false, splitConfig: { participants: [], anchorDay: 1, pausedReason: 'Someone left' } }), context('alex'));
    expect(paused).toMatchObject({ status: 'PAUSED', pausedReason: 'Someone left', upcoming: [] });
    expect(shapeRecurring(row({ isActive: false }), context('alex')).pausedReason).toBeNull();
  });

  it('stops the upcoming dates at the end date', () => {
    expect(shapeRecurring(row({ endDate: '2027-01-15' }), context('alex')).upcoming).toEqual(['2026-12-01', '2027-01-01']);
  });

  it('lets the creator and owners or admins manage it, and nobody else', () => {
    expect(shapeRecurring(row(), context('alex')).canManage).toBe(true);
    expect(shapeRecurring(row(), context('rahul', 'MEMBER')).canManage).toBe(false);
    expect(shapeRecurring(row(), context('rahul', 'ADMIN')).canManage).toBe(true);
    expect(shapeRecurring(row(), context('rahul', 'OWNER')).canManage).toBe(true);
  });

  it('calls someone who is gone a former member', () => {
    expect(shapeRecurring(row({ paidById: 'ghost' }), context('alex')).paidBy.name).toBe('Former member');
  });
});