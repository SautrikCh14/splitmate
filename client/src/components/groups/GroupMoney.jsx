import { useCallback } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import Panel from '../ui/Panel';
import Button from '../ui/Button';
import { buttonClasses } from '../ui/buttonClasses';
import EmptyState from '../ui/EmptyState';
import Skeleton from '../ui/Skeleton';
import { useAuth } from '../../hooks/useAuth';
import { useQuery } from '../../hooks/useQuery';
import { getGroupBalances, getSimplifiedSettlements } from '../../services/balanceService';
import { balanceTone, settleLink, TONE_CLASS } from '../../utils/balances';
import { formatMoney } from '../../utils/formatMoney';
import { getErrorMessage } from '../../utils/apiError';
import { cn } from '../../utils/cn';

const labelClass = 'text-xs font-semibold uppercase tracking-widest text-muted';

// The money side of a group's page: totals, everyone's balance, and the suggested payments.
// Give it a `key` that changes when the group's expenses change, and it fetches afresh.
export default function GroupMoney({ group }) {
  const { user } = useAuth();
  const fetchMoney = useCallback(
    () => Promise.all([getGroupBalances(group.id), getSimplifiedSettlements(group.id)]),
    [group.id]
  );
  const { data, error, loading, reload } = useQuery(fetchMoney);
  const money = { currency: group.currency };

  const [balances, plan] = data ?? [];
  const myBalance = balances?.myBalance;
  const myTone = myBalance === undefined ? 'muted' : balanceTone(myBalance);
  const caption = myBalance > 0 ? 'You are owed' : myBalance < 0 ? 'You owe' : 'Settled up';

  return (
    <div className="space-y-5">
      <Panel>
        <dl className="grid gap-6 sm:grid-cols-3 sm:gap-0 sm:divide-x sm:divide-line">
          <div className="sm:pr-6">
            <dt className={labelClass}>Total expenses</dt>
            <dd className="mt-3 font-display text-3xl font-semibold tabular-nums">{formatMoney(group.totalExpenses, money)}</dd>
          </div>
          <div className="sm:px-6">
            <dt className={labelClass}>Members</dt>
            <dd className="mt-3 font-display text-3xl font-semibold tabular-nums">{group.memberCount}</dd>
          </div>
          <div className="sm:pl-6">
            <dt className={labelClass}>Your balance</dt>
            <dd className={cn('mt-3 font-display text-3xl font-semibold tabular-nums', TONE_CLASS[myTone])}>
              {myBalance === undefined ? '—' : formatMoney(myBalance, { ...money, sign: true })}
            </dd>
            {myBalance !== undefined && <p className="mt-1 text-xs text-muted">{caption}</p>}
          </div>
        </dl>
      </Panel>

      {loading && (
        <div aria-busy="true" role="status">
          <p className="sr-only">Loading balances…</p>
          <Skeleton className="h-40 w-full" />
        </div>
      )}

      {error && (
        <Panel>
          <div role="alert">
            <EmptyState icon={AlertCircle} title="We couldn’t load the balances" description={getErrorMessage(error)}>
              <Button variant="secondary" onClick={reload}>
                Try again
              </Button>
            </EmptyState>
          </div>
        </Panel>
      )}

      {data && (
        <div className="grid gap-5 lg:grid-cols-12">
          <Panel className="lg:col-span-5">
            <h2 className="font-display text-xl font-semibold">Member balances</h2>
            <ul className="mt-4 divide-y divide-line border-y border-line">
              {balances.members.map((member) => (
                <li key={member.userId} className="flex items-center justify-between gap-4 py-3 text-sm">
                  <span className="truncate font-medium">
                    {member.name}
                    {member.userId === user?.id && <span className="font-normal text-muted"> (you)</span>}
                  </span>
                  <span className={cn('font-semibold tabular-nums', TONE_CLASS[balanceTone(member.balance)])}>
                    {member.balance === 0 ? 'Settled' : formatMoney(member.balance, { ...money, sign: true })}
                  </span>
                </li>
              ))}
            </ul>
          </Panel>

          <Panel className="lg:col-span-7">
            <h2 className="font-display text-xl font-semibold">Suggested payments</h2>
            {plan.settledUp ? (
              <p className="mt-4 flex items-center gap-2 text-sm text-muted">
                <CheckCircle2 className="h-4 w-4 text-positive" aria-hidden="true" />
                Everyone is settled up.
              </p>
            ) : (
              <>
                <p className="mt-1 text-sm text-muted">The fewest payments that settle the whole group.</p>
                <ul className="mt-4 divide-y divide-line border-y border-line">
                  {plan.transfers.map((transfer) => {
                    const iPay = transfer.fromId === user?.id;
                    const iReceive = transfer.toId === user?.id;
                    return (
                      <li key={`${transfer.fromId}-${transfer.toId}`} className="flex items-center gap-3 py-3 text-sm">
                        <span className="min-w-0 flex-1">
                          <span className="font-medium">{iPay ? 'You' : transfer.fromName}</span>
                          {' pay'}
                          {iPay ? '' : 's'}{' '}
                          <span className="font-medium">{iReceive ? 'you' : transfer.toName}</span>
                        </span>
                        <span className="font-semibold tabular-nums">{formatMoney(transfer.amount, money)}</span>
                        {(iPay || iReceive) && (
                          <Link
                            to={settleLink({
                              groupId: group.id,
                              userId: iPay ? transfer.toId : transfer.fromId,
                              amount: transfer.amount,
                              direction: iPay ? 'pay' : 'receive',
                            })}
                            className={buttonClasses({ variant: 'ghost', size: 'sm' })}
                          >
                            Settle up
                          </Link>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </Panel>
        </div>
      )}
    </div>
  );
}