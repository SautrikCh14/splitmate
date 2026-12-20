import { Link, useParams, useSearchParams } from 'react-router-dom';
import { AlertCircle, Lock } from 'lucide-react';
import Panel from '../components/ui/Panel';
import Button from '../components/ui/Button';
import EmptyState from '../components/ui/EmptyState';
import Skeleton from '../components/ui/Skeleton';
import { buttonClasses } from '../components/ui/buttonClasses';
import RecurringForm from '../components/recurring/RecurringForm';
import { useQuery } from '../hooks/useQuery';
import { listRecurring } from '../services/recurringService';
import { getErrorMessage } from '../utils/apiError';

function EditExisting({ id }) {
  const { data, error, reload } = useQuery(listRecurring);

  if (error) {
    return (
      <Panel>
        <div role="alert">
          <EmptyState icon={AlertCircle} title="We couldn’t load this recurring expense" description={getErrorMessage(error)}>
            <Button variant="secondary" onClick={reload}>
              Try again
            </Button>
          </EmptyState>
        </div>
      </Panel>
    );
  }

  if (!data) {
    return (
      <div aria-busy="true" role="status" className="space-y-6">
        <p className="sr-only">Loading recurring expense…</p>
        <Skeleton className="h-12 w-1/2" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  const item = data.find((entry) => entry.id === id);

  if (!item) {
    return (
      <Panel>
        <EmptyState icon={AlertCircle} title="We couldn’t find that recurring expense" description="It may have been deleted, or you may no longer be in its group.">
          <Link to="/recurring" className={buttonClasses({ variant: 'secondary' })}>
            Back to recurring expenses
          </Link>
        </EmptyState>
      </Panel>
    );
  }

  if (!item.canManage) {
    return (
      <Panel>
        <EmptyState icon={Lock} title="You can’t change this one" description="Only the person who set it up, or a group owner or admin, can change it.">
          <Link to="/recurring" className={buttonClasses({ variant: 'secondary' })}>
            Back to recurring expenses
          </Link>
        </EmptyState>
      </Panel>
    );
  }

  return <RecurringForm key={item.id} recurring={item} />;
}

export default function RecurringEditor() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();

  if (id) return <EditExisting id={id} />;
  return <RecurringForm initialGroupId={searchParams.get('group') ?? ''} />;
}