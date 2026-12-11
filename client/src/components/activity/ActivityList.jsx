import { Link } from 'react-router-dom';
import { HandCoins, History, Receipt, Users } from 'lucide-react';
import { actionLabel, activityKind, activityLink, timeAgo } from '../../utils/activity';

const ICONS = { expense: Receipt, payment: HandCoins, people: Users, other: History };
export default function ActivityList({ activities, showGroup = true }) {
  return (
    <ul className="divide-y divide-line border-y border-line">
      {activities.map((activity) => {
        const Icon = ICONS[activityKind(activity.action)];
        const exact = new Date(activity.createdAt).toLocaleString('en-IN');

        return (
          <li key={activity.id}>
            <Link
              to={activityLink(activity)}
              className="flex items-start gap-3 rounded-control px-1 py-3 transition hover:bg-accent-soft"
            >
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-control bg-accent-soft text-accent-strong">
                <Icon className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">{activity.description}</span>
                <span className="block text-xs text-muted">
                  {actionLabel(activity.action)} · {activity.actor.name}
                  {showGroup && ` · ${activity.groupName}`} ·{' '}
                  <time dateTime={activity.createdAt} title={exact}>
                    {timeAgo(activity.createdAt)}
                  </time>
                </span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}