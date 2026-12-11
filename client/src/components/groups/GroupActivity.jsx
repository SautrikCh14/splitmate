import { useCallback } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle } from 'lucide-react';
import Panel from '../ui/Panel';
import Button from '../ui/Button';
import EmptyState from '../ui/EmptyState';
import Skeleton from '../ui/Skeleton';
import ActivityList from '../activity/ActivityList';
import { useQuery } from '../../hooks/useQuery';
import { listActivity } from '../../services/activityService';
import { getErrorMessage } from '../../utils/apiError';

const RECENT_COUNT = 5;
export default function GroupActivity({ group }) {
  const fetchRecent = useCallback(() => listActivity({ groupId: group.id, page: 1, pageSize: RECENT_COUNT }), [group.id]);
  const { data, error, loading, reload } = useQuery(fetchRecent);

  let content;
  if (loading) {
    content = (
      <div aria-busy="true" role="status" className="mt-4 space-y-3">
        <p className="sr-only">Loading activity…</p>
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    );
  } else if (error) {
    content = (
      <div role="alert">
        <EmptyState icon={AlertCircle} title="We couldn’t load the activity" description={getErrorMessage(error)}>
          <Button variant="secondary" onClick={reload}>
            Try again
          </Button>
        </EmptyState>
      </div>
    );
  } else if (data.activities.length === 0) {
    content = <p className="mt-4 text-sm text-muted">Nothing has happened in this group yet.</p>;
  } else {
    content = (
      <>
        <div className="mt-4">
          <ActivityList activities={data.activities} showGroup={false} />
        </div>
        {data.pagination.total > RECENT_COUNT && (
          <Link to={`/activity?group=${encodeURIComponent(group.id)}`} className="mt-4 inline-block text-sm font-medium text-accent-strong underline">
            View all {data.pagination.total} events
          </Link>
        )}
      </>
    );
  }

  return (
    <Panel>
      <h2 className="font-display text-xl font-semibold">Recent activity</h2>
      {content}
    </Panel>
  );
}