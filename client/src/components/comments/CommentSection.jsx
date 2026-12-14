import { useCallback, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import Panel from '../ui/Panel';
import Button from '../ui/Button';
import ConfirmDialog from '../ui/ConfirmDialog';
import EmptyState from '../ui/EmptyState';
import Skeleton from '../ui/Skeleton';
import CommentForm from './CommentForm';
import CommentItem from './CommentItem';
import { useQuery } from '../../hooks/useQuery';
import { addComment, deleteComment, editComment, listComments } from '../../services/commentService';
import { getErrorMessage } from '../../utils/apiError';

export default function CommentSection({ expenseId }) {
  const fetchComments = useCallback(() => listComments(expenseId), [expenseId]);
  const { data, error, previousData, reload } = useQuery(fetchComments);
  const comments = data ?? previousData;
  const [editingId, setEditingId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);

  async function handleAdd(content) {
    await addComment(expenseId, content);
    reload();
  }

  async function handleSave(commentId, content) {
    await editComment(commentId, content);
    setEditingId(null);
    reload();
  }

  async function handleDelete() {
    await deleteComment(deleteTarget.id);
    setDeleteTarget(null);
    reload();
  }

  let content;
  if (error && !comments) {
    content = (
      <div role="alert">
        <EmptyState icon={AlertCircle} title="We couldn’t load the comments" description={getErrorMessage(error)}>
          <Button variant="secondary" onClick={reload}>
            Try again
          </Button>
        </EmptyState>
      </div>
    );
  } else if (!comments) {
    content = (
      <div aria-busy="true" role="status" className="mt-4 space-y-3">
        <p className="sr-only">Loading comments…</p>
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-12 w-full" />
      </div>
    );
  } else {
    content = (
      <>
        {comments.length === 0 ? (
          <p className="mt-4 text-sm text-muted">No comments yet. Be the first to say something.</p>
        ) : (
          <ul className="mt-2 divide-y divide-line">
            {comments.map((comment) => (
              <CommentItem
                key={comment.id}
                comment={comment}
                editing={editingId === comment.id}
                onEdit={setEditingId}
                onCancelEdit={() => setEditingId(null)}
                onSave={handleSave}
                onDelete={setDeleteTarget}
              />
            ))}
          </ul>
        )}
        <div className="mt-5 border-t border-line pt-5">
          <CommentForm label="Add a comment" submitLabel="Post comment" clearOnSuccess onSubmit={handleAdd} />
        </div>
      </>
    );
  }

  return (
    <Panel>
      <h2 className="font-display text-xl font-semibold">Comments{comments ? ` (${comments.length})` : ''}</h2>
      {content}
      <ConfirmDialog
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Delete this comment?"
        description="This removes it for everyone and cannot be undone."
        confirmLabel="Delete comment"
      />
    </Panel>
  );
}