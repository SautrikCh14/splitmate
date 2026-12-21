import { useState } from 'react';
import { Link } from 'react-router-dom';
import Panel from '../components/ui/Panel';
import Input from '../components/ui/Input';
import Button from '../components/ui/Button';
import { requestPasswordReset } from '../services/authService';
import { validateEmail } from '../utils/resetForm';
import { getErrorMessage, getFieldErrors } from '../utils/apiError';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [banner, setBanner] = useState('');
  const [sentMessage, setSentMessage] = useState('');
  const [unavailable, setUnavailable] = useState(false);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    if (busy) return;
    setBanner('');

    const problem = validateEmail(email);
    setError(problem);
    if (problem) return;

    setBusy(true);
    try {
      setSentMessage(await requestPasswordReset(email.trim()));
    } catch (failure) {
      if (failure.response?.status === 404) setUnavailable(true);
      else if (getFieldErrors(failure).email) setError(getFieldErrors(failure).email);
      else setBanner(getErrorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  let body;
  if (unavailable) {
    body = (
      <div role="status">
        <h1 className="font-display text-2xl font-semibold">Password reset is not available here</h1>
        <p className="mt-3 text-sm text-muted">
          Resetting a password needs an email service, and this version of SplitMate does not have one. If you are locked out, ask whoever runs this server to reset it.
        </p>
      </div>
    );
  } else if (sentMessage) {
    body = (
      <div role="status">
        <h1 className="font-display text-2xl font-semibold">Check the server</h1>
        <p className="mt-3 text-sm text-muted">{sentMessage}</p>
        <p className="mt-3 text-sm text-muted">The link works once and expires after 30 minutes.</p>
      </div>
    );
  } else {
    body = (
      <>
        <h1 className="font-display text-2xl font-semibold">Forgot your password?</h1>
        <p className="mt-2 text-sm text-muted">
          Enter your email. While SplitMate is in development, the reset link is printed in the terminal where the server is running.
        </p>
        <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-5">
          {banner && (
            <p role="alert" className="rounded-control border border-negative px-4 py-3 text-sm text-negative">
              {banner}
            </p>
          )}
          <Input label="Email" name="email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} error={error} />
          <Button type="submit" loading={busy}>
            Get a reset link
          </Button>
        </form>
      </>
    );
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6 py-12">
      <Link to="/" className="font-display text-2xl font-semibold">
        SplitMate
      </Link>
      <Panel raised className="mt-8">
        {body}
        <p className="mt-6 text-sm">
          <Link to="/login" className="font-medium text-accent-strong underline">
            Back to log in
          </Link>
        </p>
      </Panel>
    </main>
  );
}