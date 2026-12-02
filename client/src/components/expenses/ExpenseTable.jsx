import { Link } from 'react-router-dom';
import { categoryLabel } from '../../utils/expenseForm';
import { formatCalendarDate } from '../../utils/formatDate';
import { formatMoney } from '../../utils/formatMoney';

const headClass = 'px-3 py-2 text-left text-xs font-semibold uppercase tracking-widest text-muted';

// On a narrow screen the table scrolls sideways inside its own box, so the page never does.
export default function ExpenseTable({ expenses }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[44rem] border-collapse text-sm">
        <thead>
          <tr className="border-b border-line">
            <th scope="col" className={headClass}>Description</th>
            <th scope="col" className={headClass}>Group</th>
            <th scope="col" className={headClass}>Paid by</th>
            <th scope="col" className={headClass}>Date</th>
            <th scope="col" className={headClass}>Category</th>
            <th scope="col" className={`${headClass} text-right`}>Amount</th>
            <th scope="col" className={`${headClass} text-right`}>Your share</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {expenses.map((expense) => {
            const currency = { currency: expense.currency };
            return (
              <tr key={expense.id} className="transition hover:bg-accent-soft">
                <td className="max-w-[16rem] px-3 py-3">
                  <Link to={`/expenses/${expense.id}`} className="block truncate font-medium text-ink underline-offset-2 hover:underline">
                    {expense.description}
                  </Link>
                </td>
                <td className="px-3 py-3 text-muted">{expense.groupName}</td>
                <td className="px-3 py-3">{expense.paidBy.name}</td>
                <td className="whitespace-nowrap px-3 py-3 text-muted">{formatCalendarDate(expense.date)}</td>
                <td className="px-3 py-3 text-muted">{categoryLabel(expense.category)}</td>
                <td className="whitespace-nowrap px-3 py-3 text-right font-semibold tabular-nums">
                  {formatMoney(expense.amount, currency)}
                </td>
                <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums text-muted">
                  {formatMoney(expense.yourShare, currency)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}