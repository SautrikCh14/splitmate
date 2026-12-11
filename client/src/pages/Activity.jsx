import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertCircle, History } from 'lucide-react';
import PageHeader from '../components/layout/PageHeader';
import Panel from '../components/ui/Panel';
import Button from '../components/ui/Button';
import Select from '../components/ui/Select';
import EmptyState from '../components/ui/EmptyState';
import Pagination from '../components/ui/Pagination';
import Skeleton from '../components/ui/Skeleton';
import ActivityList from '../components/activity/ActivityList';
import { useQuery } from '../hooks/useQuery';
import { listActivity } from '../services/activityService';
import { listGroups } from '../services/groupService';
import { getErrorMessage } from '../utils/apiError';
import { cn } from '../utils/cn';

const PAGE_SIZE = 20;

export default function Activity() {
  const [searchParams, setSearchParams] = useSearchParams();
  const group = searchParams.get('group') ?? '';
  const requested = Number.parseInt(searchParams.get('page') ?? '', 10);
  const page = Number.isInteger(requested) && requested > 0 ? requested : 1;

  const fetchActivity = useCallback(
    () => listActivity({ page, pageSize: PAGE_SIZE, ...(group && { groupId: group }) }),
    [page, group]
  );
  const { data, error, loading, previousData, reload } = useQuery(fetchActivity);
  const { data: groups } = useQuery(listGroups);
  const shown = data ?? previousData;

  const show = (nextGroup, nextPage = 1) =>
    setSearchParams({ ...(nextGroup && { group: nextGroup }), ...(nextPage > 1 && { page: String(nextPage) }) });

  let content;
  if (error) {
    const notFound = error.response?.status === 404;
    content = (
      <div role="alert">
        <EmptyState
          icon={AlertCircle}
          title="We couldn’t load the activity"
          description={notFound ? 'That group could not be found.' : getErrorMessage(error)}
        >
          {notFound ? (
            <Button variant="secondary" onClick={() => show('')}>
              Show all activity
            </Button>
          ) : (
            <Button variant="secondary" onClick={reload}>
              Try again
            </Button>
          )}
        </EmptyState>
      </div>
    );
  } else if (!shown) {
    content = (
      <div aria-busy="true" role="status" className="space-y-3">
        <p className="sr-only">Loading activity…</p>
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-12 w-full" />
      </div>
    );
  } else if (shown.pagination.total === 0) {
    content = (
      <EmptyState
        icon={History}
        title="No activity yet"
        description="Expenses, payments and changes in your groups will appear here as they happen."
      />
    );
  } else {
    content = (
      <div className={cn('transition', loading && 'opacity-60')} aria-busy={loading}>
        <ActivityList activities={shown.activities} />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="What happened"
        title="Activity"
        description="Expenses, payments and changes across your groups, newest first."
      />

      <Panel>
        <Select label="Group" value={group} onChange={(event) => show(event.target.value)} className="max-w-sm">
          <option value="">All groups</option>
          {(groups ?? []).map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </Select>
      </Panel>

      <Panel className="space-y-5">
        {content}
        {shown && !error && shown.pagination.total > 0 && (
          <Pagination
            page={shown.pagination.page}
            totalPages={shown.pagination.totalPages}
            total={shown.pagination.total}
            onPage={(next) => show(group, next)}
            singular="event"
            plural="events"
          />
        )}
      </Panel>
    </div>
  );
}