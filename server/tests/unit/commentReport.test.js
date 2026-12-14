import { describe, it, expect } from 'vitest';
import { EDITED_AFTER_MS, shapeComment } from '../../src/utils/commentReport.js';

const row = (over = {}) => ({
  id: 'c1',
  expenseId: 'e1',
  userId: 'alex',
  content: 'Great dinner!',
  createdAt: new Date('2026-11-10T10:00:00.000Z'),
  updatedAt: new Date('2026-11-10T10:00:00.000Z'),
  user: { id: 'alex', name: 'Alex', email: 'secret@example.com' },
  ...over,
});

describe('shaping a comment', () => {
  it('gives the text, the author’s id and name only, and what the viewer may do', () => {
    expect(shapeComment(row(), 'alex', false)).toEqual({
      id: 'c1',
      expenseId: 'e1',
      content: 'Great dinner!',
      createdAt: new Date('2026-11-10T10:00:00.000Z'),
      updatedAt: new Date('2026-11-10T10:00:00.000Z'),
      edited: false,
      author: { id: 'alex', name: 'Alex' },
      canEdit: true,
      canDelete: true,
    });
  });

  it('lets only the author edit, and the author or a moderator delete', () => {
    const other = shapeComment(row(), 'rahul', false);
    expect([other.canEdit, other.canDelete]).toEqual([false, false]);
    const moderator = shapeComment(row(), 'rahul', true);
    expect([moderator.canEdit, moderator.canDelete]).toEqual([false, true]);
    const own = shapeComment(row(), 'alex', true);
    expect([own.canEdit, own.canDelete]).toEqual([true, true]);
  });

  it('calls a comment edited only when it changed more than a second after it was written', () => {
    const at = (ms) => new Date(new Date('2026-11-10T10:00:00.000Z').getTime() + ms);
    expect(shapeComment(row({ updatedAt: at(0) }), 'x', false).edited).toBe(false);
    expect(shapeComment(row({ updatedAt: at(EDITED_AFTER_MS) }), 'x', false).edited).toBe(false);
    expect(shapeComment(row({ updatedAt: at(EDITED_AFTER_MS + 1) }), 'x', false).edited).toBe(true);
    expect(shapeComment(row({ updatedAt: at(3_600_000) }), 'x', false).edited).toBe(true);
  });
});