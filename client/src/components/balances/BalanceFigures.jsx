import { formatMoney } from '../../utils/formatMoney';
import { balanceTone, TONE_CLASS } from '../../utils/balances';
import { cn } from '../../utils/cn';

const labelClass = 'text-xs font-semibold uppercase tracking-widest text-muted';

// You owe, owed to you, and the net of the two, for one currency.
export default function BalanceFigures({ summary }) {
  const money = { currency: summary.currency };
  return (
    <dl className="grid gap-6 sm:grid-cols-3 sm:gap-0 sm:divide-x sm:divide-line">
      <div className="sm:pr-6">
        <dt className={labelClass}>You owe</dt>
        <dd className="mt-3 font-display text-3xl font-semibold tabular-nums text-negative">
          {formatMoney(summary.youOwe, money)}
        </dd>
      </div>
      <div className="sm:px-6">
        <dt className={labelClass}>Owed to you</dt>
        <dd className="mt-3 font-display text-3xl font-semibold tabular-nums text-positive">
          {formatMoney(summary.owedToYou, money)}
        </dd>
      </div>
      <div className="sm:pl-6">
        <dt className={labelClass}>Net balance</dt>
        <dd className={cn('mt-3 font-display text-3xl font-semibold tabular-nums', TONE_CLASS[balanceTone(summary.net)])}>
          {formatMoney(summary.net, { ...money, sign: true })}
        </dd>
      </div>
    </dl>
  );
}