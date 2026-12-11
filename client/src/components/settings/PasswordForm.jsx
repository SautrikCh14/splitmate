import { useState } from 'react';
import { toast } from 'sonner';
import Panel from '../ui/Panel';
import Input from '../ui/Input';
import Button from '../ui/Button';
import { changePassword } from '../../services/profileService';
import { validateNewPassword } from '../../utils/profileForm';
import { getErrorMessage, getFieldErrors } from '../../utils/apiError';

const EMPTY = { currentPassword: '', newPassword: '', confirmPassword: '' };

export default function PasswordForm() {
  const [values, setValues] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const update = (field) => (event) => setValues((current) => ({ ...current, [field]: event.target.value }));

  async function handleSubmit(event) {
    event.preventDefault();
    if (saving) return;
    setFormError('');

    const found = validateNewPassword(values);
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setSaving(true);
    try {
      await changePassword({ currentPassword: values.currentPassword, newPassword: values.newPassword });
      setValues(EMPTY);
      toast.success('Password updated');
    } catch (error) {
      const fieldErrors = getFieldErrors(error);
      if (Object.keys(fieldErrors).length > 0) setErrors(fieldErrors);
      else setFormError(getErrorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Panel>
      <h2 className="font-display text-xl font-semibold">Password</h2>
      <form onSubmit={handleSubmit} noValidate className="mt-5 max-w-lg space-y-5">
        {formError && (
          <p role="alert" className="rounded-control border border-negative px-4 py-3 text-sm text-negative">
            {formError}
          </p>
        )}
        <Input
          label="Current password"
          name="currentPassword"
          type="password"
          autoComplete="current-password"
          value={values.currentPassword}
          onChange={update('currentPassword')}
          error={errors.currentPassword}
        />
        <Input
          label="New password"
          name="newPassword"
          type="password"
          autoComplete="new-password"
          value={values.newPassword}
          onChange={update('newPassword')}
          error={errors.newPassword}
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
        <Button type="submit" loading={saving}>
          Update password
        </Button>
      </form>
    </Panel>
  );
}