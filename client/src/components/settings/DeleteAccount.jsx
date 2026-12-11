import { useState } from 'react';
import { toast } from 'sonner';
import Panel from '../ui/Panel';
import Input from '../ui/Input';
import Button from '../ui/Button';
import Modal from '../ui/Modal';
import { useAuth } from '../../hooks/useAuth';
import { deleteAccount } from '../../services/profileService';
import { getErrorMessage, getFieldErrors } from '../../utils/apiError';

function DeleteForm({ onClose }) {
  const { signOutLocally } = useAuth();
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [fieldError, setFieldError] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    if (busy) return;
    setError('');
    setFieldError('');

    if (!password) {
      setFieldError('Enter your password to confirm');
      return;
    }

    setBusy(true);
    try {
      await deleteAccount(password);
      toast.success('Your account has been deleted');
      signOutLocally();
    } catch (failure) {
      const fieldErrors = getFieldErrors(failure);
      if (fieldErrors.password) setFieldError(fieldErrors.password);
      else setError(getErrorMessage(failure));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-5">
      {error && (
        <p role="alert" className="rounded-control border border-negative px-4 py-3 text-sm text-negative">
          {error}
        </p>
      )}
      <Input
        label="Your password"
        name="password"
        type="password"
        autoComplete="current-password"
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        error={fieldError}
      />
      <div className="flex flex-wrap justify-end gap-3">
        <Button variant="secondary" onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        <Button type="submit" variant="danger" loading={busy}>
          Delete account
        </Button>
      </div>
    </form>
  );
}

export default function DeleteAccount() {
  const [open, setOpen] = useState(false);

  return (
    <Panel className="border-negative">
      <h2 className="font-display text-xl font-semibold text-negative">Delete account</h2>
      <p className="mt-2 max-w-xl text-sm text-muted">
        Your name and email are removed and you can no longer log in. The expenses and payments you were part of stay in your
        groups, so everyone else’s balances remain correct, but they will show “Deleted user” instead of your name. This cannot
        be undone.
      </p>
      <p className="mt-2 max-w-xl text-sm text-muted">
        You can only delete your account once you do not own any group and every balance is settled.
      </p>
      <Button variant="danger" className="mt-5" onClick={() => setOpen(true)}>
        Delete my account
      </Button>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Delete your account?"
        description="Enter your password to confirm. This cannot be undone."
      >
        <DeleteForm onClose={() => setOpen(false)} />
      </Modal>
    </Panel>
  );
}