import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, HandCoins, Plus, Users } from 'lucide-react';
import { buttonClasses } from '../components/ui/buttonClasses';
import Button from '../components/ui/Button';
import Panel from '../components/ui/Panel';
import EmptyState from '../components/ui/EmptyState';
import Skeleton from '../components/ui/Skeleton';
import BalanceSummary from '../components/dashboard/BalanceSummary';
import SpendingCharts from '../components/dashboard/SpendingCharts';
import RecentTransactions from '../components/dashboard/RecentTransactions';
import OutstandingBalances from '../components/dashboard/OutstandingBalances';
import MyGroups from '../components/dashboard/MyGroups';
import ActivityFeed from '../components/dashboard/ActivityFeed';
import { useAuth } from '../hooks/useAuth';
import { useQuery } from '../hooks/useQuery';
import { getAnalytics } from '../services/analyticsService';
import { listActivity } from '../services/activityService';
import { getUserSummary } from '../services/balanceService';
import { listExpenses } from '../services/expenseService';
import { listGroups } from '../services/groupService';

import { periodRange } from '../utils/analytics';
import { getErrorMessage } from '../utils/apiError';

const fetchRecent = () => listExpenses({ page: 1, pageSize: 5, sortBy: 'date', order: 'desc' });
const fetchTrend = () => getAnalytics(periodRange('6m'));
const fetchActivity = () => listActivity({ page: 1, pageSize: 6 });

function getGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

// Each part of the dashboard loads on its own, so one failure never blanks the whole page.
function Loading({ className = 'h-40', label }) {
  return (
    <div aria-busy="true" role="status" className={className}>
      <p className="sr-only">{label}</p>
      <Skeleton className="h-full w-full" />
    </div>
  );
}

function Failed({ title, error, onRetry, className = '' }) {
  return (
    <Panel className={className}>
      <div role="alert">
        <EmptyState icon={AlertCircle} title={title} description={getErrorMessage(error)}>
          <Button variant="secondary" onClick={onRetry}>
            Try again
          </Button>
        </EmptyState>
      </div>
    </Panel>
  );
}

export default function Dashboard() {
  const { user } = useAuth();
  const summary = useQuery(getUserSummary);
  const groups = useQuery(listGroups);
  const recent = useQuery(fetchRecent);
  const trend = useQuery(fetchTrend);
  const activity = useQuery(fetchActivity);

  const balances = useMemo(
    () => new Map((summary.data?.groups ?? []).map((group) => [group.groupId, group.myBalance])),
    [summary.data]
  );
  const firstName = user.name.split(' ')[0];

  return (
    <div className="space-y-8">
      <header className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <h1 className="font-display text-4xl font-semibold sm:text-5xl">
          {getGreeting()}, {firstName}.
        </h1>

        <div className="flex flex-wrap gap-3">
          <Link to="/expenses/new" className={buttonClasses()}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add expense
          </Link>
          <Link to="/groups/new" className={buttonClasses({ variant: 'secondary' })}>
            <Users className="h-4 w-4" aria-hidden="true" />
            Create group
          </Link>
          <Link to="/balances" className={buttonClasses({ variant: 'secondary' })}>
            <HandCoins className="h-4 w-4" aria-hidden="true" />
            Settle up
          </Link>
        </div>
      </header>

      {summary.loading && <Loading className="h-44" label="Loading your balances…" />}
      {summary.error && <Failed title="We couldn’t load your balances" error={summary.error} onRetry={summary.reload} />}
      {summary.data && <BalanceSummary summaries={summary.data.summaries} preferredCurrency={user.preferredCurrency} />}

      {trend.loading && <Loading className="h-80" label="Loading your spending…" />}
      {trend.error && <Failed title="We couldn’t load your spending" error={trend.error} onRetry={trend.reload} />}
      {trend.data && <SpendingCharts analytics={trend.data} />}

      <div className="grid gap-5 lg:grid-cols-12">
        {recent.loading && <Loading className="h-48 lg:col-span-7" label="Loading recent expenses…" />}
        {recent.error && <Failed className="lg:col-span-7" title="We couldn’t load expenses" error={recent.error} onRetry={recent.reload} />}
        {recent.data && <RecentTransactions expenses={recent.data.expenses} />}

        {summary.loading && <Loading className="h-48 lg:col-span-5" label="Loading balances…" />}
        {summary.data && <OutstandingBalances owedToYou={summary.data.owedToYou} youOwe={summary.data.youOwe} />}

        {groups.loading && <Loading className="h-48 lg:col-span-5" label="Loading your groups…" />}
        {groups.error && <Failed className="lg:col-span-5" title="We couldn’t load your groups" error={groups.error} onRetry={groups.reload} />}
        {groups.data && <MyGroups groups={groups.data} balances={balances} />}

        {activity.loading && <Loading className="h-48 lg:col-span-7" label="Loading recent activity…" />}
        {activity.error && <Failed className="lg:col-span-7" title="We couldn’t load recent activity" error={activity.error} onRetry={activity.reload} />}
        {activity.data && <ActivityFeed activities={activity.data.activities} />}
      </div>
    </div>
  );
}