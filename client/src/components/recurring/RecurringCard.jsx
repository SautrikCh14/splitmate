import { Link } from 'react-router-dom';
import { Pause, Pencil, Play, Trash2 } from 'lucide-react';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import Panel from '../ui/Panel';
import { buttonClasses } from '../ui/buttonClasses';
import { formatCalendarDate } from '../../utils/formatDate';
import { formatMoney } from '../../utils/formatMoney';
import { describeSplit, frequencyLabel } from '../../utils/recurringForm';

const STATUS = {
  ACTIVE: { label: 'Active', tone: 'positive' },
  PAUSED: { label: 'Paused', tone: 'neutral' },
  FINISHED: { label: 'Finished', tone: 'neutral' },
};

export default function RecurringCard({ item, busy, onPause, onResume, onDelete }) {
  const status = STATUS[item.status];
  const later = item.upcoming.slice(1);

  return (
    <Panel as="article" aria-label={item.description}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate font-display text-xl font-semibold">{item.description}</h2>
          <p className="mt-1 text-sm text-muted">
            {item.groupName} · {frequencyLabel(item.frequency)}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Badge tone={status.tone}>{status.label}</Badge>
          <p className="font-display text-2xl font-semibold tabular-nums">{formatMoney(item.amount, { currency: item.currency })}</p>
        </div>
      </div>

      <dl className="mt-4 grid gap-x-8 gap-y-2 text-sm sm:grid-cols-2">
        {item.status === 'ACTIVE' && (
          <div>
            <dt className="inline text-muted">Next: </dt>
            <dd className="inline font-medium">{formatCalendarDate(item.nextDueDate)}</dd>
            {later.length > 0 && (
              <dd className="block text-xs text-muted">Then {later.map((date) => formatCalendarDate(date)).join(', ')}</dd>
            )}
          </div>
        )}
        {item.endDate && (
          <div>
            <dt className="inline text-muted">Ends: </dt>
            <dd className="inline font-medium">{formatCalendarDate(item.endDate)}</dd>
          </div>
        )}
        <div>
          <dt className="inline text-muted">Paid by: </dt>
          <dd className="inline font-medium">{item.paidBy.name}</dd>
        </div>
        <div>
          <dd className="text-muted">{describeSplit(item)}</dd>
        </div>
      </dl>

      {item.status === 'PAUSED' && item.pausedReason && (
        <p role="note" className="mt-4 rounded-control border border-line px-4 py-3 text-sm text-muted">
          Paused automatically: {item.pausedReason}.
        </p>
      )}

      {item.canManage && (
        <div className="mt-5 flex flex-wrap gap-2">
          <Link to={`/recurring/${item.id}/edit`} className={buttonClasses({ variant: 'secondary', size: 'sm' })} aria-label={`Edit ${item.description}`}>
            <Pencil className="h-4 w-4" aria-hidden="true" />
            Edit
          </Link>
          {item.status === 'ACTIVE' && (
            <Button variant="secondary" size="sm" disabled={busy} onClick={() => onPause(item)} aria-label={`Pause ${item.description}`}>
              <Pause className="h-4 w-4" aria-hidden="true" />
              Pause
            </Button>
          )}
          {item.status === 'PAUSED' && (
            <Button variant="secondary" size="sm" disabled={busy} onClick={() => onResume(item)} aria-label={`Resume ${item.description}`}>
              <Play className="h-4 w-4" aria-hidden="true" />
              Resume
            </Button>
          )}
          <Button variant="danger" size="sm" disabled={busy} onClick={() => onDelete(item)} aria-label={`Delete ${item.description}`}>
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            Delete
          </Button>
        </div>
      )}
    </Panel>
  );
}