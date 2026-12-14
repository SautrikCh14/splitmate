import { useCallback, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, ArrowLeft, Pencil, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import Panel from '../components/ui/Panel';
import Button from '../components/ui/Button';
import { buttonClasses } from '../components/ui/buttonClasses';
import EmptyState from '../components/ui/EmptyState';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import Skeleton from '../components/ui/Skeleton';
import { useQuery } from '../hooks/useQuery';
import { deleteExpense, getExpense } from '../services/expenseService';
import { categoryLabel, SPLIT_METHODS } from '../utils/expenseForm';
import { formatCalendarDate } from '../utils/formatDate';
import { formatMoney } from '../utils/formatMoney';
import { formatPercent } from '../utils/money';
import { getErrorMessage } from '../utils/apiError';
import CommentSection from '../components/comments/CommentSection'; 

const labelClass = 'text-xs font-semibold uppercase tracking-widest text-muted';

export default function ExpenseDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const fetchExpense = useCallback(() => getExpense(id), [id]);
  const { data: expense, error, loading, reload } = useQuery(fetchExpense);
  const [deleteOpen, setDeleteOpen] = useState(false);

  if (loading) {
    return (
      <div aria-busy="true" role="status" className="space-y-6">
        <p className="sr-only">Loading expense…</p>
        <Skeleton className="h-12 w-1/2" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  if (error) {
    const notFound = error.response?.status === 404;
    return (
      <Panel>
        <div role="alert">
          <EmptyState
            icon={AlertCircle}
            title={notFound ? 'We couldn’t find that expense' : 'We couldn’t load this expense'}
            description={notFound ? 'It may have been deleted, or you may no longer be in its group.' : getErrorMessage(error)}
          >
            {notFound ? (
              <Link to="/expenses" className={buttonClasses({ variant: 'secondary' })}>
                Back to all expenses
              </Link>
            ) : (
              <Button variant="secondary" onClick={reload}>
                Try again
              </Button>
            )}
          </EmptyState>
        </div>
      </Panel>
    );
  }

  const currency = { currency: expense.currency };
  const methodLabel = SPLIT_METHODS.find((method) => method.value === expense.splitType)?.label;

  async function handleDelete() {
    await deleteExpense(expense.id);
    toast.success(`Deleted “${expense.description}”`);
    navigate('/expenses');
  }

  return (
    <div className="space-y-8">
      <header>
        <Link to="/expenses" className="inline-flex items-center gap-1 text-sm font-medium text-muted transition hover:text-ink">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          All expenses
        </Link>

        <div className="mt-5 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <p className={labelClass}>
              {categoryLabel(expense.category)} · {formatCalendarDate(expense.date)}
            </p>
            <h1 className="mt-2 font-display text-4xl font-semibold sm:text-5xl">{expense.description}</h1>
            <p className="mt-3 text-muted">
              In{' '}
              <Link to={`/groups/${expense.groupId}`} className="font-medium text-accent-strong underline">
                {expense.groupName}
              </Link>
              {' · '}paid by {expense.paidBy.name}
              {' · '}added by {expense.createdBy.name}
            </p>
          </div>

          {expense.canEdit && (
            <div className="flex flex-wrap gap-3">
              <Link to={`/expenses/${expense.id}/edit`} className={buttonClasses({ variant: 'secondary' })}>
                <Pencil className="h-4 w-4" aria-hidden="true" />
                Edit
              </Link>
              <Button variant="danger" onClick={() => setDeleteOpen(true)}>
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                Delete
              </Button>
            </div>
          )}
        </div>
      </header>

      <Panel>
        <dl className="grid gap-6 sm:grid-cols-3 sm:gap-0 sm:divide-x sm:divide-line">
          <div className="sm:pr-6">
            <dt className={labelClass}>Total</dt>
            <dd className="mt-3 font-display text-3xl font-semibold tabular-nums">{formatMoney(expense.amount, currency)}</dd>
          </div>
          <div className="sm:px-6">
            <dt className={labelClass}>Your share</dt>
            <dd className="mt-3 font-display text-3xl font-semibold tabular-nums">{formatMoney(expense.yourShare, currency)}</dd>
          </div>
          <div className="sm:pl-6">
            <dt className={labelClass}>Split</dt>
            <dd className="mt-3 font-display text-3xl font-semibold">{methodLabel}</dd>
          </div>
        </dl>
      </Panel>

      {expense.notes && (
        <Panel>
          <h2 className="font-display text-xl font-semibold">Notes</h2>
          <p className="mt-3 whitespace-pre-line text-muted">{expense.notes}</p>
        </Panel>
      )}

      <Panel>
        <h2 className="font-display text-xl font-semibold">Who owes what</h2>
        <ul className="mt-4 divide-y divide-line border-y border-line">
          {expense.splits.map((split) => (
            <li key={split.userId} className="flex items-center justify-between gap-4 py-3 text-sm">
              <span className="truncate font-medium">{split.name}</span>
              <span className="flex items-center gap-3">
                {split.percentage !== null && <span className="text-xs text-muted">{formatPercent(split.percentage)}</span>}
                {split.shares !== null && (
                  <span className="text-xs text-muted">
                    {split.shares} {split.shares === 1 ? 'share' : 'shares'}
                  </span>
                )}
                <span className="font-semibold tabular-nums">{formatMoney(split.amount, currency)}</span>
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-3 flex justify-between text-sm font-semibold">
          <span>Total</span>
          <span className="tabular-nums">{formatMoney(expense.amount, currency)}</span>
        </p>
      </Panel>
                <CommentSection expenseId={expense.id} />
      <ConfirmDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={handleDelete}
        title={`Delete ${expense.description}?`}
        description="This removes the expense and recalculates everyone’s balances. It cannot be undone."
        confirmLabel="Delete expense"
      />
    </div>
  );
}