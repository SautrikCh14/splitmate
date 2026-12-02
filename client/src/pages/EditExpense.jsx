import { useCallback } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AlertCircle, Lock } from 'lucide-react';
import Panel from '../components/ui/Panel';
import Button from '../components/ui/Button';
import { buttonClasses } from '../components/ui/buttonClasses';
import EmptyState from '../components/ui/EmptyState';
import Skeleton from '../components/ui/Skeleton';
import ExpenseForm from '../components/expenses/ExpenseForm';
import { useQuery } from '../hooks/useQuery';
import { getExpense } from '../services/expenseService';
import { getErrorMessage } from '../utils/apiError';

export default function EditExpense() {
  const { id } = useParams();
  const fetchExpense = useCallback(() => getExpense(id), [id]);
  const { data: expense, error, loading, reload } = useQuery(fetchExpense);

  if (loading) {
    return (
      <div aria-busy="true" role="status" className="space-y-6">
        <p className="sr-only">Loading expense…</p>
        <Skeleton className="h-12 w-1/2" />
        <Skeleton className="h-96 w-full" />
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

  if (!expense.canEdit) {
    return (
      <Panel>
        <EmptyState
          icon={Lock}
          title="You can’t edit this expense"
          description="Only the person who added it, or a group owner or admin, can change it."
        >
          <Link to={`/expenses/${expense.id}`} className={buttonClasses({ variant: 'secondary' })}>
            Back to the expense
          </Link>
        </EmptyState>
      </Panel>
    );
  }

  return <ExpenseForm key={expense.id} expense={expense} />;
}