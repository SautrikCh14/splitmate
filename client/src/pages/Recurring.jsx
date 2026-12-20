import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, Plus, Repeat } from 'lucide-react';
import { toast } from 'sonner';
import PageHeader from '../components/layout/PageHeader';
import Panel from '../components/ui/Panel';
import Button from '../components/ui/Button';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import EmptyState from '../components/ui/EmptyState';
import Skeleton from '../components/ui/Skeleton';
import { buttonClasses } from '../components/ui/buttonClasses';
import RecurringCard from '../components/recurring/RecurringCard';
import { useQuery } from '../hooks/useQuery';
import { deleteRecurring, listRecurring, pauseRecurring, resumeRecurring } from '../services/recurringService';
import { getErrorMessage } from '../utils/apiError';

export default function Recurring() {
  const { data, error, loading, previousData, reload } = useQuery(listRecurring);
  const [busyId, setBusyId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const items = data ?? previousData;

  async function run(item, action, message) {
    setBusyId(item.id);
    try {
      await action(item.id);
      toast.success(message);
      reload();
    } catch (failure) {
      toast.error(getErrorMessage(failure));
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete() {
    await deleteRecurring(deleteTarget.id);
    toast.success(`Deleted “${deleteTarget.description}”`);
    setDeleteTarget(null);
    reload();
  }

  let content;
  if (error && !items) {
    content = (
      <Panel>
        <div role="alert">
          <EmptyState icon={AlertCircle} title="We couldn’t load your recurring expenses" description={getErrorMessage(error)}>
            <Button variant="secondary" onClick={reload}>
              Try again
            </Button>
          </EmptyState>
        </div>
      </Panel>
    );
  } else if (!items) {
    content = (
      <div aria-busy="true" role="status" className="space-y-4">
        <p className="sr-only">Loading recurring expenses…</p>
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  } else if (items.length === 0) {
    content = (
      <Panel>
        <EmptyState
          icon={Repeat}
          title="No recurring expenses yet"
          description="Rent, subscriptions, a weekly grocery run: set it up once and it is added to the group on time, every time."
        >
          <Link to="/recurring/new" className={buttonClasses()}>
            Set one up
          </Link>
        </EmptyState>
      </Panel>
    );
  } else {
    content = (
      <div className={loading ? 'space-y-4 opacity-60 transition' : 'space-y-4'} aria-busy={loading}>
        {items.map((item) => (
          <RecurringCard
            key={item.id}
            item={item}
            busy={busyId === item.id}
            onPause={(target) => run(target, pauseRecurring, `Paused “${target.description}”`)}
            onResume={(target) => run(target, resumeRecurring, `Resumed “${target.description}”`)}
            onDelete={setDeleteTarget}
          />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="On a schedule"
        title="Recurring expenses"
        description="Expenses that repeat. Each one is added to its group automatically on its date."
      >
        <Link to="/recurring/new" className={buttonClasses()}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          New recurring expense
        </Link>
      </PageHeader>

      {content}

      <ConfirmDialog
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title={deleteTarget ? `Delete ${deleteTarget.description}?` : 'Delete?'}
        description="It stops repeating. The expenses it already added to the group stay exactly as they are."
        confirmLabel="Delete recurring expense"
      />
    </div>
  );
}