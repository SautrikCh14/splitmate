import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, cleanup, within, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import CommentSection from '../src/components/comments/CommentSection.jsx';
import api from '../src/services/api.js';
import * as commentService from '../src/services/commentService.js';
import { validateComment } from '../src/utils/commentForm.js';
import { shapeComment } from '../../server/src/utils/commentReport.js';
import { commentSchema } from '../../server/src/validators/commentValidators.js';

vi.mock('../src/services/commentService.js');

const apiError = (status, data) => Object.assign(new Error('x'), { response: { status, data } });
const networkError = () => Object.assign(new Error('Network Error'), { request: {} });

const HOUR = 3_600_000;
const ago = (ms) => new Date(Date.now() - ms);
const people = { alex: { id: 'alex', name: 'Alex Sharma' }, rahul: { id: 'rahul', name: 'Rahul Verma' } };
const stored = [
  { id: 'c1', expenseId: 'e1', userId: 'alex', content: 'Great dinner!', createdAt: ago(3 * HOUR), updatedAt: ago(3 * HOUR), user: people.alex },
  { id: 'c2', expenseId: 'e1', userId: 'rahul', content: 'Agreed, the prawns were amazing', createdAt: ago(2 * HOUR), updatedAt: new Date(ago(2 * HOUR).getTime() + 60_000), user: people.rahul },
  { id: 'c3', expenseId: 'e1', userId: 'rahul', content: 'Line one\nLine two', createdAt: ago(HOUR), updatedAt: ago(HOUR), user: people.rahul },
];
const serve = (viewer = 'alex', moderator = false, rows = stored) =>
  rows.map((row) => ({ ...shapeComment(row, viewer, moderator), createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() }));

async function ready(viewer, moderator, rows) {
  commentService.listComments.mockResolvedValue(serve(viewer, moderator, rows));
  render(<CommentSection expenseId="e1" />);
  await screen.findByRole('heading', { name: /Comments/ });
}

beforeEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('comment text rules', () => {
  it('asks for something to be written, and stops at 1,000 characters', () => {
    expect(validateComment('Nice')).toBe('');
    expect(validateComment('')).toBe('Write a comment');
    expect(validateComment('   ')).toBe('Write a comment');
    expect(validateComment('x'.repeat(1000))).toBe('');
    expect(validateComment('x'.repeat(1001))).toBe('Comments can be up to 1,000 characters');
    expect(validateComment('😀'.repeat(1000))).toBe('');
    expect(validateComment('😀'.repeat(1001))).toBe('Comments can be up to 1,000 characters');
    expect(validateComment(`  ${'x'.repeat(1000)}  `)).toBe('');
  });

  it('accepts and refuses exactly the same comments as the server (3,000 random ones)', () => {
    let state = 31337;
    const next = () => ((state = (state * 1664525 + 1013904223) >>> 0) / 4294967296);
    const pieces = ['a', 'Z', '7', ' ', '\n', '\t', '😀', 'é', '₹', '!', 'xx'];
    for (let run = 0; run < 3000; run += 1) {
      const wanted = next() < 0.1 ? 1000 + Math.floor(next() * 6) - 3 : Math.floor(next() * 12);
      const text = next() < 0.3 && wanted > 12 ? '😀'.repeat(wanted) : Array.from({ length: wanted }, () => pieces[Math.floor(next() * pieces.length)]).join('');
      const clientOk = validateComment(text) === '';
      const serverOk = commentSchema.safeParse({ content: text }).success;
      expect(clientOk, JSON.stringify(text.length)).toBe(serverOk);
    }
  });
});

describe('the comment service', () => {
  it('uses the right addresses and unwraps the answers', async () => {
    const real = await vi.importActual('../src/services/commentService.js');
    const original = { get: api.get, post: api.post, put: api.put, delete: api.delete };
    api.get = vi.fn().mockResolvedValue({ data: { comments: [1] } });
    api.post = vi.fn().mockResolvedValue({ data: { comment: 'new' } });
    api.put = vi.fn().mockResolvedValue({ data: { comment: 'edited' } });
    api.delete = vi.fn().mockResolvedValue({});

    expect(await real.listComments('e 1')).toEqual([1]);
    expect(api.get).toHaveBeenCalledWith('/expenses/e%201/comments');
    expect(await real.addComment('e1', 'Hi')).toBe('new');
    expect(api.post).toHaveBeenCalledWith('/expenses/e1/comments', { content: 'Hi' });
    expect(await real.editComment('c1', 'Hello')).toBe('edited');
    expect(api.put).toHaveBeenCalledWith('/comments/c1', { content: 'Hello' });
    await real.deleteComment('c1');
    expect(api.delete).toHaveBeenCalledWith('/comments/c1');
    Object.assign(api, original);
  });
});

describe('reading comments', () => {
  it('lists them oldest first, with who wrote them, when, and whether they were edited', async () => {
    await ready();
    expect(screen.getByRole('heading', { name: 'Comments (3)' })).toBeTruthy();
    const items = screen.getAllByRole('listitem');
    expect(items[0]).toHaveTextContent('Alex Sharma · 3 hours ago');
    expect(items[0]).toHaveTextContent('Great dinner!');
    expect(items[0]).not.toHaveTextContent('edited');
    expect(items[1]).toHaveTextContent('Rahul Verma · 2 hours ago · edited');
    expect(screen.getByText(/Line one/)).toHaveClass('whitespace-pre-line');
  });

  it('shows Edit and Delete only where the server says the person may', async () => {
    await ready('alex', false);
    expect(screen.getByRole('button', { name: 'Edit comment by Alex Sharma' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Delete comment by Alex Sharma' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /comment by Rahul Verma/ })).toBeNull();
  });

  it('lets a moderator delete anyone’s, but edit only their own', async () => {
    await ready('alex', true);
    expect(screen.getAllByRole('button', { name: /^Delete comment by/ })).toHaveLength(3);
    expect(screen.getAllByRole('button', { name: /^Edit comment by/ })).toHaveLength(1);
  });

  it('has an empty state, and a retry after a failure', async () => {
    const user = userEvent.setup();
    await ready('alex', false, []);
    expect(screen.getByText(/no comments yet/i)).toBeTruthy();

    cleanup();
    commentService.listComments.mockRejectedValueOnce(networkError()).mockResolvedValueOnce(serve());
    render(<CommentSection expenseId="e1" />);
    expect(await screen.findByRole('alert')).toHaveTextContent(/cannot reach the server/i);
    await user.click(screen.getByRole('button', { name: /try again/i }));
    expect(await screen.findByRole('heading', { name: 'Comments (3)' })).toBeTruthy();
  });
});

describe('writing a comment', () => {
  it('sends the trimmed text, clears the box, and shows the new list', async () => {
    const user = userEvent.setup();
    await ready();
    commentService.addComment.mockResolvedValue({});
    commentService.listComments.mockResolvedValue(serve('alex', false, stored.slice(0, 1)));

    await user.type(screen.getByLabelText('Add a comment'), '  Nice one!  ');
    await user.click(screen.getByRole('button', { name: 'Post comment' }));

    await waitFor(() => expect(commentService.addComment).toHaveBeenCalledWith('e1', 'Nice one!'));
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Comments (1)' })).toBeTruthy());
    expect(screen.getByLabelText('Add a comment')).toHaveValue('');
    expect(commentService.listComments).toHaveBeenCalledTimes(2);
  });

  it('refuses nothing, and more than 1,000 characters, without contacting the server', async () => {
    const user = userEvent.setup();
    await ready();
    await user.click(screen.getByRole('button', { name: 'Post comment' }));
    expect(await screen.findByText('Write a comment')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Add a comment'), { target: { value: 'x'.repeat(1001) } });
    await user.click(screen.getByRole('button', { name: 'Post comment' }));
    expect(await screen.findByText('Comments can be up to 1,000 characters')).toBeTruthy();
    expect(commentService.addComment).not.toHaveBeenCalled();
  });

  it('shows a character count once the comment gets long', async () => {
    await ready();
    expect(screen.queryByText(/characters$/)).toBeNull();
    fireEvent.change(screen.getByLabelText('Add a comment'), { target: { value: 'x'.repeat(950) } });
    expect(screen.getByText('950/1000 characters')).toBeTruthy();
  });

  it('shows the server’s objection or a network failure, and keeps what was typed', async () => {
    const user = userEvent.setup();
    await ready();
    commentService.addComment.mockRejectedValueOnce(apiError(400, { message: 'x', errors: { content: 'Comments can be up to 1,000 characters' } }));
    await user.type(screen.getByLabelText('Add a comment'), 'Hello');
    await user.click(screen.getByRole('button', { name: 'Post comment' }));
    expect(await screen.findByText('Comments can be up to 1,000 characters')).toBeTruthy();

    commentService.addComment.mockRejectedValueOnce(networkError());
    await user.click(screen.getByRole('button', { name: 'Post comment' }));
    expect(await screen.findByText(/cannot reach the server/i)).toBeTruthy();
    expect(screen.getByLabelText('Add a comment')).toHaveValue('Hello');
  });

  it('cannot be posted twice while it is being sent', async () => {
    const user = userEvent.setup();
    await ready();
    let finish;
    commentService.addComment.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    await user.type(screen.getByLabelText('Add a comment'), 'Once');
    await user.click(screen.getByRole('button', { name: 'Post comment' }));
    const button = screen.getByRole('button', { name: 'Post comment' });
    expect(button).toBeDisabled();
    fireEvent.submit(button.closest('form'));
    expect(commentService.addComment).toHaveBeenCalledTimes(1);
    finish({});
  });

  it('keeps the old list on screen while the new one loads', async () => {
    const user = userEvent.setup();
    await ready();
    commentService.addComment.mockResolvedValue({});
    commentService.listComments.mockReturnValue(new Promise(() => {}));
    await user.type(screen.getByLabelText('Add a comment'), 'More');
    await user.click(screen.getByRole('button', { name: 'Post comment' }));
    await waitFor(() => expect(commentService.listComments).toHaveBeenCalledTimes(2));
    expect(screen.getByText('Great dinner!')).toBeTruthy();
  });
});

describe('editing a comment', () => {
  it('opens the text for editing, saves the trimmed change, and shows the new list', async () => {
    const user = userEvent.setup();
    await ready();
    commentService.editComment.mockResolvedValue({});
    await user.click(screen.getByRole('button', { name: 'Edit comment by Alex Sharma' }));

    const box = screen.getByLabelText('Edit comment');
    expect(box).toHaveValue('Great dinner!');
    await user.clear(box);
    await user.type(box, '  Great dinner, thanks!  ');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(commentService.editComment).toHaveBeenCalledWith('c1', 'Great dinner, thanks!'));
    await waitFor(() => expect(screen.queryByLabelText('Edit comment')).toBeNull());
    expect(commentService.listComments).toHaveBeenCalledTimes(2);
  });

  it('can be cancelled without changing anything, and will not save a blank comment', async () => {
    const user = userEvent.setup();
    await ready();
    await user.click(screen.getByRole('button', { name: 'Edit comment by Alex Sharma' }));
    await user.clear(screen.getByLabelText('Edit comment'));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Write a comment')).toBeTruthy();
    expect(commentService.editComment).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByLabelText('Edit comment')).toBeNull();
    expect(screen.getByText('Great dinner!')).toBeTruthy();
  });
});

describe('deleting a comment', () => {
  it('asks first, then deletes and shows the new list', async () => {
    const user = userEvent.setup();
    await ready();
    commentService.deleteComment.mockResolvedValue();
    await user.click(screen.getByRole('button', { name: 'Delete comment by Alex Sharma' }));

    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('Delete this comment?')).toBeTruthy();
    expect(commentService.deleteComment).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Delete comment' }));

    await waitFor(() => expect(commentService.deleteComment).toHaveBeenCalledWith('c1'));
    await waitFor(() => expect(commentService.listComments).toHaveBeenCalledTimes(2));
  });

  it('can be cancelled, and explains a refusal without closing', async () => {
    const user = userEvent.setup();
    await ready();
    await user.click(screen.getByRole('button', { name: 'Delete comment by Alex Sharma' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));
    expect(commentService.deleteComment).not.toHaveBeenCalled();

    commentService.deleteComment.mockRejectedValue(apiError(403, { message: 'You can only delete your own comments' }));
    await user.click(screen.getByRole('button', { name: 'Delete comment by Alex Sharma' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete comment' }));
    expect(await within(screen.getByRole('dialog')).findByRole('alert')).toHaveTextContent('You can only delete your own comments');
    expect(commentService.listComments).toHaveBeenCalledTimes(1);
  });
});