import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { compactAmount, monthLabel } from '../../utils/analytics';
import { formatMoney } from '../../utils/formatMoney';

export default function MonthlyChart({ monthly, currency }) {
  const data = monthly.map((entry) => ({ ...entry, label: monthLabel(entry.month) }));

  return (
    <figure>
      <div className="h-72 w-full" role="img" aria-label="Bar chart of spending by month">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="#d9d6cc" />
            <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={12} />
            <YAxis
              tickFormatter={(value) => compactAmount(value, currency)}
              tickLine={false}
              axisLine={false}
              fontSize={12}
              width={56}
            />
            <Tooltip formatter={(value, name) => [formatMoney(value, { currency }), name]} cursor={{ fill: '#e6e1f8' }} />
            <Bar dataKey="spent" name="Group spending" fill="#6750d8" radius={[4, 4, 0, 0]} />
            <Bar dataKey="yourShare" name="Your share" fill="#2f8f6b" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      <table className="sr-only">
        <caption>Spending by month</caption>
        <thead>
          <tr>
            <th scope="col">Month</th>
            <th scope="col">Group spending</th>
            <th scope="col">Your share</th>
          </tr>
        </thead>
        <tbody>
          {data.map((entry) => (
            <tr key={entry.month}>
              <th scope="row">{entry.label}</th>
              <td>{formatMoney(entry.spent, { currency })}</td>
              <td>{formatMoney(entry.yourShare, { currency })}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <p className="mt-2 flex gap-4 text-xs text-muted" aria-hidden="true">
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-[#6750d8]" />Group spending</span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-[#2f8f6b]" />Your share</span>
      </p>
    </figure>
  );
}