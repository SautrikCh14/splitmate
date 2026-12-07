import { Link } from 'react-router-dom';
import Avatar from '../ui/Avatar';
import { buttonClasses } from '../ui/buttonClasses';
import { formatMoney } from '../../utils/formatMoney';
import { settleLink, TONE_CLASS } from '../../utils/balances';
import { cn } from '../../utils/cn';

// People on one side of the ledger. `direction` is "receive" for people who owe you and
// "pay" for people you owe; it decides what the Settle up button opens.
export default function PeopleList({ people, direction, emptyText, limit }) {
  const shown = limit ? people.slice(0, limit) : people;
  const tone = direction === 'receive' ? 'positive' : 'negative';

  if (people.length === 0) return <p className="mt-3 text-sm text-muted">{emptyText}</p>;

  return (
    <ul className="mt-3 divide-y divide-line border-y border-line">
      {shown.map((person) => (
        <li key={`${person.groupId}-${person.userId}`} className="flex items-center gap-3 py-3">
          <Avatar name={person.name} size="sm" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{person.name}</p>
            <p className="truncate text-xs text-muted">{person.groupName}</p>
          </div>
          <p className={cn('text-sm font-semibold tabular-nums', TONE_CLASS[tone])}>
            {formatMoney(person.amount, { currency: person.currency })}
          </p>
          <Link
            to={settleLink({ groupId: person.groupId, userId: person.userId, amount: person.amount, direction })}
            className={buttonClasses({ variant: 'ghost', size: 'sm' })}
            aria-label={`Settle up with ${person.name} in ${person.groupName}`}
          >
            Settle up
          </Link>
        </li>
      ))}
      {limit && people.length > limit && (
        <li className="py-3 text-center text-xs text-muted">and {people.length - limit} more</li>
      )}
    </ul>
  );
}