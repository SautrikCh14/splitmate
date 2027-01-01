import { useState } from 'react';
import Button from '../ui/Button';
import { resendVerification } from '../../services/authService';
import { getErrorMessage } from '../../utils/apiError';

export default function ResendVerification({ email }) {
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleClick() {
    setBusy(true);
    try {
      setMessage(await resendVerification(email.trim()));
    } catch (error) {
      setMessage(getErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <Button type="button" onClick={handleClick} loading={busy}>
        Resend email
      </Button>
      {message && (
        <p role="status" className="text-sm text-muted">
          {message}
        </p>
      )}
    </div>
  );
}
