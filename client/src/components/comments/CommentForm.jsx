import { useState } from 'react';
import Textarea from '../ui/Textarea';
import Button from '../ui/Button';
import { COMMENT_MAX, COUNTER_FROM, commentLength, validateComment } from '../../utils/commentForm';
import { getErrorMessage, getFieldErrors } from '../../utils/apiError';

export default function CommentForm({ label, initialValue = '', submitLabel, clearOnSuccess = false, onSubmit, onCancel }) {
  const [text, setText] = useState(initialValue);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const length = commentLength(text);

  async function handleSubmit(event) {
    event.preventDefault();
    if (busy) return;

    const problem = validateComment(text);
    setError(problem);
    if (problem) return;

    setBusy(true);
    try {
      await onSubmit(text.trim());
      if (clearOnSuccess) setText('');
    } catch (failure) {
      setError(getFieldErrors(failure).content ?? getErrorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-3">
      <Textarea
        label={label}
        name="content"
        value={text}
        onChange={(event) => setText(event.target.value)}
        error={error}
        hint={length >= COUNTER_FROM ? `${length}/${COMMENT_MAX} characters` : undefined}
      />
      <div className="flex flex-wrap gap-3">
        <Button type="submit" size="sm" loading={busy}>
          {submitLabel}
        </Button>
        {onCancel && (
          <Button variant="ghost" size="sm" onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}