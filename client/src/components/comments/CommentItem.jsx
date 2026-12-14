import Avatar from '../ui/Avatar';
import Button from '../ui/Button';
import CommentForm from './CommentForm';
import { timeAgo } from '../../utils/activity';

export default function CommentItem({ comment, editing, onEdit, onCancelEdit, onSave, onDelete }) {
  const exact = new Date(comment.createdAt).toLocaleString('en-IN');

  return (
    <li className="flex gap-3 py-4">
      <Avatar name={comment.author.name} size="sm" />
      <div className="min-w-0 flex-1">
        <p className="text-sm">
          <span className="font-medium">{comment.author.name}</span>
          <span className="text-xs text-muted">
            {' · '}
            <time dateTime={comment.createdAt} title={exact}>
              {timeAgo(comment.createdAt)}
            </time>
            {comment.edited && ' · edited'}
          </span>
        </p>

        {editing ? (
          <div className="mt-2">
            <CommentForm
              label="Edit comment"
              initialValue={comment.content}
              submitLabel="Save"
              onSubmit={(content) => onSave(comment.id, content)}
              onCancel={onCancelEdit}
            />
          </div>
        ) : (
          <>
            <p className="mt-1 whitespace-pre-line break-words text-sm text-ink">{comment.content}</p>
            {(comment.canEdit || comment.canDelete) && (
              <div className="mt-2 flex gap-1">
                {comment.canEdit && (
                  <Button variant="ghost" size="sm" onClick={() => onEdit(comment.id)} aria-label={`Edit comment by ${comment.author.name}`}>
                    Edit
                  </Button>
                )}
                {comment.canDelete && (
                  <Button variant="ghost" size="sm" onClick={() => onDelete(comment)} aria-label={`Delete comment by ${comment.author.name}`}>
                    Delete
                  </Button>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </li>
  );
}