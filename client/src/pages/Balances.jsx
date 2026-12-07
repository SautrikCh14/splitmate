import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, ChevronRight, PartyPopper } from 'lucide-react';
import PageHeader from '../components/layout/PageHeader';
import Panel from '../components/ui/Panel';
import Button from '../components/ui/Button';
import EmptyState from '../components/ui/EmptyState';
import Skeleton from '../components/ui/Skeleton';
import BalanceFigures from '../components/balances/BalanceFigures';
import CurrencySwitch from '../components/balances/CurrencySwitch';
import PeopleList from '../components/balances/PeopleList';
import { useAuth } from '../hooks/useAuth';
import { useQuery } from '../hooks/useQuery';
import { getUserSummary } from '../services/balanceService';
import { describeBalance, EMPTY_SUMMARY, pickSummary, TONE_CLASS } from '../utils/balances';
import { getErrorMessage } from '../utils/apiError';
import { cn } from '../utils/cn';

export default function Balances() {
  const { user } = useAuth();
  const { data, error, loading, reload } = useQuery(getUserSummary);
  const [chosen, setChosen] = useState(null);

  const header = (
    <PageHeader
      eyebrow="Who owes whom"
      title="Balances"
      description="What you owe and are owed across your groups. Rupees and dollars are never added together."
    />
  );

  if (loading) {
    return (
      <div className="space-y-8">
        {header}
        <div aria-busy="true" role="status" className="space-y-5">
          <p className="sr-only">Loading balances…</p>
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-8">
        {header}
        <Panel>
          <div role="alert">
            <EmptyState icon={AlertCircle} title="We couldn’t load your balances" description={getErrorMessage(error)}>
              <Button variant="secondary" onClick={reload}>
                Try again
              </Button>
            </EmptyState>
          </div>
        </Panel>
      </div>
    );
  }

  const summary =
    data.summaries.find((item) => item.currency === chosen) ??
    pickSummary(data.summaries, user?.preferredCurrency) ?? { currency: user?.preferredCurrency ?? 'INR', ...EMPTY_SUMMARY };

  const inCurrency = (item) => item.currency === summary.currency;
  const owedToYou = data.owedToYou.filter(inCurrency);
  const youOwe = data.youOwe.filter(inCurrency);
  const groups = data.groups.filter(inCurrency);
  const allSettled = owedToYou.length === 0 && youOwe.length === 0;

  return (
    <div className="space-y-8">
      {header}

      <CurrencySwitch
        currencies={data.summaries.map((item) => item.currency)}
        value={summary.currency}
        onChange={setChosen}
      />

      <Panel raised>
        <BalanceFigures summary={summary} />
      </Panel>

      {allSettled ? (
        <Panel>
          <EmptyState
            icon={PartyPopper}
            title="You’re all settled up"
            description="Nobody owes you anything and you owe nobody, in this currency."
          />
        </Panel>
      ) : (
        <div className="grid gap-5 lg:grid-cols-2">
          <Panel>
            <h2 className="font-display text-xl font-semibold">People who owe you</h2>
            <PeopleList people={owedToYou} direction="receive" emptyText="Nobody owes you anything." />
          </Panel>
          <Panel>
            <h2 className="font-display text-xl font-semibold">People you owe</h2>
            <PeopleList people={youOwe} direction="pay" emptyText="You don’t owe anyone." />
          </Panel>
        </div>
      )}

      {groups.length > 0 && (
        <Panel>
          <h2 className="font-display text-xl font-semibold">By group</h2>
          <ul className="mt-3 divide-y divide-line border-y border-line">
            {groups.map((group) => {
              const { text, tone } = describeBalance(group.myBalance, group.currency);
              return (
                <li key={group.groupId}>
                  <Link
                    to={`/groups/${group.groupId}`}
                    className="flex items-center justify-between gap-4 rounded-control px-2 py-3 transition hover:bg-accent-soft"
                  >
                    <span className="truncate text-sm font-medium">{group.name}</span>
                    <span className="flex items-center gap-2">
                      <span className={cn('text-sm font-semibold', TONE_CLASS[tone])}>{text}</span>
                      <ChevronRight className="h-4 w-4 text-muted" aria-hidden="true" />
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </Panel>
      )}
    </div>
  );
}