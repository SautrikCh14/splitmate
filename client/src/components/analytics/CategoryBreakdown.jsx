import { Cell, Pie, PieChart, ResponsiveContainer } from 'recharts';
import { categoryLabel } from '../../utils/expenseForm';
import { categoryColor } from '../../utils/analytics';
import { formatMoney } from '../../utils/formatMoney';
import { formatPercent } from '../../utils/money';

// Where the money goes. The list beside the donut is the real content; the donut is decoration.
export default function CategoryBreakdown({ categories, currency }) {
  if (categories.length === 0) return <p className="text-sm text-muted">No spending in this period.</p>;

  return (
    <div className="grid items-center gap-6 sm:grid-cols-2">
      <div className="h-56 w-full" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={categories} dataKey="spent" nameKey="category" innerRadius={58} outerRadius={92} paddingAngle={2} stroke="none">
              {categories.map((entry) => (
                <Cell key={entry.category} fill={categoryColor(entry.category)} />
              ))}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
      </div>

      <ul className="divide-y divide-line border-y border-line">
        {categories.map((entry) => (
          <li key={entry.category} className="flex items-center gap-3 py-2.5 text-sm">
            <span className="h-3 w-3 shrink-0 rounded-sm" style={{ backgroundColor: categoryColor(entry.category) }} aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate font-medium">{categoryLabel(entry.category)}</span>
            <span className="text-xs text-muted">{formatPercent(entry.sharePercent)}</span>
            <span className="w-24 text-right font-semibold tabular-nums">{formatMoney(entry.spent, { currency })}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}