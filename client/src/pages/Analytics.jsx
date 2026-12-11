import { useCallback, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, ChartNoAxesColumn } from 'lucide-react';
import PageHeader from '../components/layout/PageHeader';
import Panel from '../components/ui/Panel';
import Button from '../components/ui/Button';
import Select from '../components/ui/Select';
import EmptyState from '../components/ui/EmptyState';
import Skeleton from '../components/ui/Skeleton';
import { buttonClasses } from '../components/ui/buttonClasses';
import CurrencySwitch from '../components/balances/CurrencySwitch';
import SummaryFigures from '../components/analytics/SummaryFigures';
import MonthlyChart from '../components/analytics/MonthlyChart';
import CategoryBreakdown from '../components/analytics/CategoryBreakdown';
import MemberTable from '../components/analytics/MemberTable';
import { useQuery } from '../hooks/useQuery';
import { getAnalytics } from '../services/analyticsService';
import { PERIOD_OPTIONS, periodRange } from '../utils/analytics';
import { getErrorMessage } from '../utils/apiError';
import { cn } from '../utils/cn';

export default function Analytics() {
  const [groupId, setGroupId] = useState('');
  const [currency, setCurrency] = useState('');
  const [period, setPeriod] = useState('12m');

  const range = useMemo(() => periodRange(period), [period]);
  const fetchAnalytics = useCallback(
    // A group has its own currency, so the two are never sent together.
    () => getAnalytics({ ...(groupId ? { groupId } : currency ? { currency } : {}), ...range }),
    [groupId, currency, range]
  );
  const { data, error, loading, previousData, reload } = useQuery(fetchAnalytics);
  const shown = data ?? previousData;

  const header = (
    <PageHeader
      eyebrow="Spending"
      title="Analytics"
      description="Where the money goes, month by month and category by category. Different currencies are never added together."
    />
  );

  if (error) {
    return (
      <div className="space-y-8">
        {header}
        <Panel>
          <div role="alert">
            <EmptyState icon={AlertCircle} title="We couldn’t load the analytics" description={getErrorMessage(error)}>
              <Button variant="secondary" onClick={reload}>
                Try again
              </Button>
            </EmptyState>
          </div>
        </Panel>
      </div>
    );
  }

  if (!shown) {
    return (
      <div className="space-y-8">
        {header}
        <div aria-busy="true" role="status" className="space-y-5">
          <p className="sr-only">Loading analytics…</p>
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-80 w-full" />
        </div>
      </div>
    );
  }

  const refreshing = loading;
  const empty = shown.totals.expenseCount === 0;

  return (
    <div className="space-y-8">
      {header}

      <Panel className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Select
            label="Group"
            value={groupId}
            onChange={(event) => {
              setGroupId(event.target.value);
              setCurrency('');
            }}
          >
            <option value="">{`All groups in ${shown.currency}`}</option>
            {shown.groups.map((group) => (
              <option key={group.id} value={group.id}>
                {group.name}
              </option>
            ))}
          </Select>
          <Select label="Period" value={period} onChange={(event) => setPeriod(event.target.value)}>
            {PERIOD_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        </div>
        {!groupId && (
          <CurrencySwitch
            currencies={shown.currencies}
            value={shown.currency}
            onChange={(next) => {
              setCurrency(next);
              setGroupId('');
            }}
          />
        )}
      </Panel>

      <div className={cn('space-y-8 transition', refreshing && 'opacity-60')} aria-busy={refreshing}>
        {empty ? (
          <Panel>
            <EmptyState
              icon={ChartNoAxesColumn}
              title="No spending in this period"
              description="Try a longer period, or add an expense to start building the picture."
            >
              <Link to="/expenses/new" className={buttonClasses()}>
                Add expense
              </Link>
            </EmptyState>
          </Panel>
        ) : (
          <>
            <Panel raised>
              <SummaryFigures totals={shown.totals} currency={shown.currency} />
            </Panel>

            <Panel>
              <h2 className="font-display text-xl font-semibold">Spending by month</h2>
              <div className="mt-4">
                <MonthlyChart monthly={shown.monthly} currency={shown.currency} />
              </div>
            </Panel>

            <div className="grid gap-5 lg:grid-cols-2">
              <Panel>
                <h2 className="font-display text-xl font-semibold">By category</h2>
                <div className="mt-4">
                  <CategoryBreakdown categories={shown.categories} currency={shown.currency} />
                </div>
              </Panel>
              <Panel>
                <h2 className="font-display text-xl font-semibold">Top spenders</h2>
                <p className="mt-1 text-sm text-muted">Who paid the most, and how that compares with what they consumed.</p>
                <div className="mt-4">
                  <MemberTable members={shown.members} currency={shown.currency} />
                </div>
              </Panel>
            </div>
          </>
        )}
      </div>
    </div>
  );
}