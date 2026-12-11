import Avatar from '../ui/Avatar';
import { formatMoney } from '../../utils/formatMoney';
import { balanceTone, TONE_CLASS } from '../../utils/balances';
import { cn } from '../../utils/cn';

const headClass = 'px-3 py-2 text-left text-xs font-semibold uppercase tracking-widest text-muted';

// Who paid, who consumed, and the difference, biggest payer first.
export default function MemberTable({ members, currency }) {
  if (members.length === 0) return <p className="text-sm text-muted">No spending in this period.</p>;

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[30rem] border-collapse text-sm">
        <thead>
          <tr className="border-b border-line">
            <th scope="col" className={headClass}>Person</th>
            <th scope="col" className={`${headClass} text-right`}>Paid</th>
            <th scope="col" className={`${headClass} text-right`}>Their share</th>
            <th scope="col" className={`${headClass} text-right`}>Difference</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {members.map((member) => (
            <tr key={member.userId}>
              <td className="px-3 py-3">
                <span className="flex items-center gap-3">
                  <Avatar name={member.name} size="sm" />
                  <span className="font-medium">{member.name}</span>
                </span>
              </td>
              <td className="px-3 py-3 text-right tabular-nums">{formatMoney(member.paid, { currency })}</td>
              <td className="px-3 py-3 text-right tabular-nums text-muted">{formatMoney(member.share, { currency })}</td>
              <td className={cn('px-3 py-3 text-right font-semibold tabular-nums', TONE_CLASS[balanceTone(member.net)])}>
                {formatMoney(member.net, { currency, sign: true })}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}