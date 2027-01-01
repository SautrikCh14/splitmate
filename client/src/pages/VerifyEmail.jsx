import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Panel from '../components/ui/Panel';
import Button from '../components/ui/Button';
import { verifyEmail } from '../services/authService';
import { getErrorMessage } from '../utils/apiError';
import { readResetToken } from '../utils/resetForm';

export default function VerifyEmail() {
  const [params] = useSearchParams();
  const token = readResetToken(params);
  const [done, setDone] = useState(false);
  const [error, setError] = useState(token ? '' : 'This verification link is invalid or has expired');
  const [busy, setBusy] = useState(false);

  // A button, so that email scanners opening the link do not use it up
  async function handleClick() {
    setBusy(true);
    setError('');
    try {
      await verifyEmail(token);
      setDone(true);
    } catch (failure) {
      setError(getErrorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6 py-12">
      <Link to="/" className="font-display text-2xl font-semibold">
        SplitMate
      </Link>
      <Panel raised className="mt-8">
        <h1 className="font-display text-2xl font-semibold">{done ? 'Email verified' : 'Verify your email'}</h1>
        {error && (
          <p role="alert" className="mt-3 text-sm text-negative">
            {error}. To get a new link, try logging in.
          </p>
        )}
        {!done && token && (
          <Button type="button" className="mt-6" onClick={handleClick} loading={busy}>
            Verify my email
          </Button>
        )}
        <p className="mt-6 text-sm">
          <Link to="/login" className="font-medium text-accent-strong underline">
            Go to log in
          </Link>
        </p>
      </Panel>
    </main>
  );
}
