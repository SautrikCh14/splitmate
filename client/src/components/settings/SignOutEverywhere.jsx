import { useState } from 'react';
import { toast } from 'sonner';
import Panel from '../ui/Panel';
import Button from '../ui/Button';
import ConfirmDialog from '../ui/ConfirmDialog';
import { useAuth } from '../../hooks/useAuth';
import { logoutEverywhere } from '../../services/authService';

export default function SignOutEverywhere() {
  const { signOutLocally } = useAuth();
  const [open, setOpen] = useState(false);

  async function handleConfirm() {
    await logoutEverywhere();
    toast.success('Logged out of every device');
    signOutLocally();
  }

  return (
    <Panel>
      <h2 className="font-display text-xl font-semibold">Devices</h2>
      <p className="mt-2 max-w-xl text-sm text-muted">
        Forgot to log out on a shared computer, or think someone else may have your login? This logs you out everywhere, including
        here. Changing your password does the same for every other device.
      </p>
      <Button variant="secondary" className="mt-5" onClick={() => setOpen(true)}>
        Log out of all devices
      </Button>

      <ConfirmDialog
        open={open}
        onClose={() => setOpen(false)}
        onConfirm={handleConfirm}
        title="Log out of every device?"
        description="You will need to log in again, here and on every other device."
        confirmLabel="Log out everywhere"
        tone="primary"
      />
    </Panel>
  );
}