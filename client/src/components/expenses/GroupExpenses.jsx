import { useCallback } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, Receipt } from 'lucide-react';
import Panel from '../ui/Panel';
import Button from '../ui/Button';
import { buttonClasses } from '../ui/buttonClasses';
import EmptyState from '../ui/EmptyState';
import Skeleton from '../ui/Skeleton';
import { useQuery } from '../../hooks/useQuery';
import { listExpenses } from '../../services/expenseService';
import { formatCalendarDate } from '../../utils/formatDate';
import { formatMoney } from '../../utils/formatMoney';
import { getErrorMessage } from '../../utils/apiError';

const RECENT_COUNT = 5;

// The latest expenses of one group, on the group's own page.
export default function GroupExpenses({ group }) {
  const fetchRecent = useCallback(
    () => listExpenses({ groupId: group.id, page: 1, pageSize: RECENT_COUNT, sortBy: 'date', order: 'desc' }),
    [group.id]
  );
  const { data, error, loading, reload } = useQuery(fetchRecent);
  const addLink = `/expenses/new?group=${encodeURIComponent(group.id)}`;

  let content;
  if (loading) {
    content = (
      <div aria-busy="true" role="status" className="mt-4 space-y-3">
        <p className="sr-only">Loading expenses…</p>
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    );
  } else if (error) {
    content = (
      <div role="alert">
        <EmptyState icon={AlertCircle} title="We couldn’t load expenses" description={getErrorMessage(error)}>
          <Button variant="secondary" onClick={reload}>
            Try again
          </Button>
        </EmptyState>
      </div>
    );
  } else if (data.expenses.length === 0) {
    content = (
      <EmptyState
        icon={Receipt}
        title="No expenses yet"
        description="Add the first shared expense to start tracking who owes whom."
      >
        <Link to={addLink} className={buttonClasses({ variant: 'secondary' })}>
          Add expense
        </Link>
      </EmptyState>
    );
  } else {
    content = (
      <>
        <ul className="mt-4 divide-y divide-line border-y border-line">
          {data.expenses.map((expense) => (
            <li key={expense.id}>
              <Link
                to={`/expenses/${expense.id}`}
                className="flex items-center justify-between gap-4 rounded-control px-2 py-3 transition hover:bg-accent-soft"
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">{expense.description}</span>
                  <span className="block truncate text-xs text-muted">
                    {expense.paidBy.name} paid · {formatCalendarDate(expense.date)}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block text-sm font-semibold tabular-nums">
                    {formatMoney(expense.amount, { currency: expense.currency })}
                  </span>
                  <span className="block text-xs tabular-nums text-muted">
                    Your share {formatMoney(expense.yourShare, { currency: expense.currency })}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
        <div className="mt-4 flex flex-wrap gap-3">
          <Link to={addLink} className={buttonClasses({ variant: 'secondary', size: 'sm' })}>
            Add expense
          </Link>
          {data.pagination.total > RECENT_COUNT && (
            <Link to={`/expenses?group=${encodeURIComponent(group.id)}`} className={buttonClasses({ variant: 'ghost', size: 'sm' })}>
              View all {data.pagination.total}
            </Link>
          )}
        </div>
      </>
    );
  }

  return (
    <Panel>
      <h2 className="font-display text-xl font-semibold">Expenses</h2>
      {content}
    </Panel>
  );
}