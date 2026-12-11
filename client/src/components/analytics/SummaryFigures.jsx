import { formatMoney } from '../../utils/formatMoney';

const labelClass = 'text-xs font-semibold uppercase tracking-widest text-muted';

export default function SummaryFigures({ totals, currency }) {
  const money = { currency };
  const figures = [
    { label: 'Total spent', value: formatMoney(totals.spent, money) },
    { label: 'Your share', value: formatMoney(totals.yourShare, money) },
    { label: 'You paid', value: formatMoney(totals.youPaid, money) },
    { label: 'Expenses', value: String(totals.expenseCount) },
  ];

  return (
    <dl className="grid grid-cols-2 gap-6 lg:grid-cols-4 lg:gap-0 lg:divide-x lg:divide-line">
      {figures.map((figure) => (
        <div key={figure.label} className="lg:px-6 lg:first:pl-0 lg:last:pr-0">
          <dt className={labelClass}>{figure.label}</dt>
          <dd className="mt-3 font-display text-2xl font-semibold tabular-nums sm:text-3xl">{figure.value}</dd>
        </div>
      ))}
    </dl>
  );
}