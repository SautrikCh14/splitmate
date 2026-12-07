import { Link } from 'react-router-dom';
import Panel from '../ui/Panel';
import PanelHeader from './PanelHeader';
import GroupIcon from '../groups/GroupIcon';
import { formatMoney } from '../../utils/formatMoney';
import { describeBalance, TONE_CLASS } from '../../utils/balances';
import { cn } from '../../utils/cn';

const SHOWN = 5;

export default function MyGroups({ groups, balances }) {
  return (
    <Panel className="lg:col-span-5">
      <PanelHeader title="My groups" to="/groups" />
      {groups.length === 0 ? (
        <p className="mt-4 text-sm text-muted">
          You are not in any group yet. <Link to="/groups/new" className="font-medium text-accent-strong underline">Create one</Link>.
        </p>
      ) : (
        <ul className="mt-4 divide-y divide-line border-y border-line">
          {groups.slice(0, SHOWN).map((group) => {
            const balance = balances.get(group.id);
            const described = balance === undefined ? null : describeBalance(balance, group.currency);
            return (
              <li key={group.id}>
                <Link
                  to={`/groups/${group.id}`}
                  className="flex items-center gap-3 rounded-control py-3 transition hover:bg-accent-soft"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control bg-accent-soft text-accent-strong">
                    <GroupIcon name={group.icon} className="h-4 w-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{group.name}</span>
                    <span className="block text-xs text-muted">
                      {group.memberCount} {group.memberCount === 1 ? 'member' : 'members'} ·{' '}
                      {formatMoney(group.totalExpenses, { currency: group.currency })} spent
                    </span>
                  </span>
                  {described && (
                    <span className={cn('shrink-0 text-xs font-semibold', TONE_CLASS[described.tone])}>{described.text}</span>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}