import { useState } from 'react';
import Panel from '../ui/Panel';
import CurrencySwitch from '../balances/CurrencySwitch';
import { formatMoney } from '../../utils/formatMoney';
import { balanceTone, EMPTY_SUMMARY, pickSummary, TONE_CLASS } from '../../utils/balances';
import { cn } from '../../utils/cn';

const labelClass = 'text-xs font-semibold uppercase tracking-widest text-muted';

// `summaries` has one entry per currency; the figures shown are for one currency at a time.
export default function BalanceSummary({ summaries, preferredCurrency }) {
  const [chosen, setChosen] = useState(null);
  const summary =
    summaries.find((item) => item.currency === chosen) ??
    pickSummary(summaries, preferredCurrency) ?? { currency: preferredCurrency ?? 'INR', ...EMPTY_SUMMARY };
  const money = { currency: summary.currency };

  const figures = [
    { label: 'You owe', value: formatMoney(summary.youOwe, money), tone: 'text-negative' },
    { label: 'Owed to you', value: formatMoney(summary.owedToYou, money), tone: 'text-positive' },
    { label: 'Group expenses', value: formatMoney(summary.totalGroupExpenses, money), tone: 'text-ink' },
  ];

  return (
    <div className="space-y-4">
      <CurrencySwitch currencies={summaries.map((item) => item.currency)} value={summary.currency} onChange={setChosen} />

      <div className="grid gap-5 lg:grid-cols-12">
        <Panel raised className="lg:col-span-5">
          <p className={labelClass}>Net balance</p>
          <p
            className={cn(
              'mt-3 font-display text-5xl font-semibold tabular-nums sm:text-6xl',
              TONE_CLASS[balanceTone(summary.net)]
            )}
          >
            {formatMoney(summary.net, { ...money, sign: true })}
          </p>
          <p className="mt-2 text-sm text-muted">
            {summary.net > 0 ? 'Overall, you are owed money' : summary.net < 0 ? 'Overall, you owe money' : 'You are all square'}
          </p>
        </Panel>

        <Panel className="lg:col-span-7">
          <dl className="grid h-full gap-6 sm:grid-cols-3 sm:gap-0 sm:divide-x sm:divide-line">
            {figures.map((item) => (
              <div key={item.label} className="sm:px-6 sm:first:pl-0 sm:last:pr-0">
                <dt className={labelClass}>{item.label}</dt>
                <dd className={cn('mt-3 font-display text-2xl font-semibold tabular-nums', item.tone)}>{item.value}</dd>
              </div>
            ))}
          </dl>
        </Panel>
      </div>
    </div>
  );
}