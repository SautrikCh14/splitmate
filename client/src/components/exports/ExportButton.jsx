import { useState } from 'react';
import { Download } from 'lucide-react';
import { toast } from 'sonner';
import Button from '../ui/Button';
import { getErrorMessage } from '../../utils/apiError';

export default function ExportButton({ label = 'Export CSV', title, disabled = false, onExport }) {
  const [busy, setBusy] = useState(false);

  async function handleClick() {
    if (busy) return;
    setBusy(true);
    try {
      await onExport();
    } catch (error) {
      toast.error(getErrorMessage(error, 'We couldn’t create the export. Please try again.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button variant="secondary" loading={busy} disabled={disabled} onClick={handleClick} title={title}>
      {!busy && <Download className="h-4 w-4" aria-hidden="true" />}
      {label}
    </Button>
  );
}