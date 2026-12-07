import { Link } from 'react-router-dom';
import Panel from '../ui/Panel';
import PanelHeader from './PanelHeader';
import { formatCalendarDate } from '../../utils/formatDate';
import { formatMoney } from '../../utils/formatMoney';

export default function RecentTransactions({ expenses }) {
  return (
    <Panel className="lg:col-span-7">
      <PanelHeader title="Recent transactions" to="/expenses" />
      {expenses.length === 0 ? (
        <p className="mt-4 text-sm text-muted">
          No expenses yet. <Link to="/expenses/new" className="font-medium text-accent-strong underline">Add the first one</Link>.
        </p>
      ) : (
        <ul className="mt-4 divide-y divide-line border-y border-line">
          {expenses.map((expense) => (
            <li key={expense.id}>
              <Link
                to={`/expenses/${expense.id}`}
                className="flex items-center justify-between gap-4 rounded-control py-3 transition hover:bg-accent-soft"
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">{expense.description}</span>
                  <span className="block truncate text-xs text-muted">
                    {expense.groupName} · {expense.paidBy.name} paid · {formatCalendarDate(expense.date)}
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
      )}
    </Panel>
  );
}