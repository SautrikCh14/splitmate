import { formatLongDate } from './formatDate';

const LABELS = {
  EXPENSE_ADDED: 'Expense added',
  EXPENSE_EDITED: 'Expense edited',
  EXPENSE_DELETED: 'Expense deleted',
  SETTLEMENT_RECORDED: 'Payment recorded',
  SETTLEMENT_VOIDED: 'Payment cancelled',
};

// "MEMBER_JOINED" -> "Member joined", for any kind of event not listed above.
function humanize(action) {
  const words = action.toLowerCase().split('_').join(' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export const actionLabel = (action) => LABELS[action] ?? humanize(action);

export function activityKind(action) {
  if (action.startsWith('EXPENSE_')) return 'expense';
  if (action.startsWith('SETTLEMENT_')) return 'payment';
  if (/^(MEMBER|GROUP|INVITE|ROLE)_/.test(action)) return 'people';
  return 'other';
}

// Where clicking an event goes: the expense itself when it still exists, otherwise the group.
export function activityLink({ action, metadata, groupId }) {
  if ((action === 'EXPENSE_ADDED' || action === 'EXPENSE_EDITED') && typeof metadata?.expenseId === 'string') {
    return `/expenses/${encodeURIComponent(metadata.expenseId)}`;
  }
  if (action.startsWith('SETTLEMENT_')) return '/settlements';
  return `/groups/${encodeURIComponent(groupId)}`;
}

// "just now", "5 minutes ago", "3 hours ago", "yesterday", "4 days ago", then a plain date.
export function timeAgo(timestamp, now = new Date()) {
  const seconds = Math.round((now - new Date(timestamp)) / 1000);
  if (seconds < 45) return 'just now'; // also covers a clock that is slightly ahead

  const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return relative.format(-minutes, 'minute');
  const hours = Math.round(minutes / 60);
  if (hours < 24) return relative.format(-hours, 'hour');
  const days = Math.round(hours / 24);
  if (days < 7) return relative.format(-days, 'day');
  return formatLongDate(timestamp);
}