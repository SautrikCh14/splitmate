import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Panel from '../components/ui/Panel';
import Input from '../components/ui/Input';
import Button from '../components/ui/Button';
import { resetPassword } from '../services/authService';
import { readResetToken, validateReset } from '../utils/resetForm';
import { getErrorMessage, getFieldErrors } from '../utils/apiError';

const INVALID_LINK = 'This reset link is invalid or has expired';

function Shell({ children }) {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6 py-12">
      <Link to="/" className="font-display text-2xl font-semibold">
        SplitMate
      </Link>
      <Panel raised className="mt-8">
        {children}
      </Panel>
    </main>
  );
}

function BadLink() {
  return (
    <Shell>
      <div role="alert">
        <h1 className="font-display text-2xl font-semibold">{INVALID_LINK}</h1>
        <p className="mt-3 text-sm text-muted">Reset links work once and expire after 30 minutes. Ask for a new one.</p>
        <p className="mt-5 text-sm">
          <Link to="/forgot-password" className="font-medium text-accent-strong underline">
            Get a new link
          </Link>
        </p>
      </div>
    </Shell>
  );
}

export default function ResetPassword() {
  const [searchParams] = useSearchParams();
  const token = readResetToken(searchParams);
  const [values, setValues] = useState({ password: '', confirmPassword: '' });
  const [errors, setErrors] = useState({});
  const [banner, setBanner] = useState('');
  const [linkRejected, setLinkRejected] = useState(false);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!token || linkRejected) return <BadLink />;

  if (done) {
    return (
      <Shell>
        <div role="status">
          <h1 className="font-display text-2xl font-semibold">Password changed</h1>
          <p className="mt-3 text-sm text-muted">You can log in with your new password now.</p>
          <p className="mt-5 text-sm">
            <Link to="/login" className="font-medium text-accent-strong underline">
              Go to log in
            </Link>
          </p>
        </div>
      </Shell>
    );
  }

  const update = (field) => (event) => setValues((current) => ({ ...current, [field]: event.target.value }));

  async function handleSubmit(event) {
    event.preventDefault();
    if (busy) return;
    setBanner('');

    const found = validateReset(values);
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setBusy(true);
    try {
      await resetPassword({ token, password: values.password });
      setDone(true);
    } catch (failure) {
      const fieldErrors = getFieldErrors(failure);
      if (fieldErrors.token) setLinkRejected(true);
      else if (Object.keys(fieldErrors).length > 0) setErrors({ password: fieldErrors.password, confirmPassword: fieldErrors.confirmPassword });
      else setBanner(getErrorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell>
      <h1 className="font-display text-2xl font-semibold">Choose a new password</h1>
      <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-5">
        {banner && (
          <p role="alert" className="rounded-control border border-negative px-4 py-3 text-sm text-negative">
            {banner}
          </p>
        )}
        <Input
          label="New password"
          name="password"
          type="password"
          autoComplete="new-password"
          value={values.password}
          onChange={update('password')}
          error={errors.password}
          hint="At least 8 characters, with a letter and a number."
        />
        <Input
          label="Confirm new password"
          name="confirmPassword"
          type="password"
          autoComplete="new-password"
          value={values.confirmPassword}
          onChange={update('confirmPassword')}
          error={errors.confirmPassword}
        />
        <Button type="submit" loading={busy}>
          Change password
        </Button>
      </form>
    </Shell>
  );
}