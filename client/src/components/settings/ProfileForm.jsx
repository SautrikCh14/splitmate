import { useState } from 'react';
import { toast } from 'sonner';
import Panel from '../ui/Panel';
import Input from '../ui/Input';
import Select from '../ui/Select';
import Button from '../ui/Button';
import { useAuth } from '../../hooks/useAuth';
import { updateProfile } from '../../services/profileService';
import { CURRENCY_OPTIONS } from '../../utils/currencies';
import { validateProfile } from '../../utils/profileForm';
import { getErrorMessage, getFieldErrors } from '../../utils/apiError';

export default function ProfileForm() {
  const { user, updateUser } = useAuth();
  const [name, setName] = useState(user.name);
  const [currency, setCurrency] = useState(user.preferredCurrency);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const unchanged = name.trim() === user.name && currency === user.preferredCurrency;

  async function handleSubmit(event) {
    event.preventDefault();
    if (saving) return;
    setFormError('');

    const found = validateProfile({ name });
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setSaving(true);
    try {
      const updated = await updateProfile({ name: name.trim(), preferredCurrency: currency });
      updateUser(updated);
      setName(updated.name);
      toast.success('Profile updated');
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
      <h2 className="font-display text-xl font-semibold">Profile</h2>
      <form onSubmit={handleSubmit} noValidate className="mt-5 max-w-lg space-y-5">
        {formError && (
          <p role="alert" className="rounded-control border border-negative px-4 py-3 text-sm text-negative">
            {formError}
          </p>
        )}
        <Input label="Name" name="name" autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} error={errors.name} />
        <Input label="Email" name="email" value={user.email} disabled readOnly hint="Your email address cannot be changed." />
        <Select
          label="Preferred currency"
          value={currency}
          onChange={(event) => setCurrency(event.target.value)}
          error={errors.preferredCurrency}
          hint="Used for your dashboard totals. Each group keeps its own currency."
        >
          {CURRENCY_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </Select>
        <Button type="submit" loading={saving} disabled={unchanged}>
          Save changes
        </Button>
      </form>
    </Panel>
  );
}