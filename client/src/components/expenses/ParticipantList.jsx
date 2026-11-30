import Avatar from '../ui/Avatar';
import Button from '../ui/Button';
import { formatMoney } from '../../utils/formatMoney';
import { cn } from '../../utils/cn';

const VALUE_FIELDS = {
  EXACT: { label: 'amount', placeholder: '0.00', suffix: '' },
  PERCENTAGE: { label: 'percentage', placeholder: '0', suffix: '%' },
  SHARES: { label: 'shares', placeholder: '1', suffix: 'shares' },
};

// Who is in the split, what each person types (for the methods that need it), and the amount
// the server calculated for them. Nothing here does any money arithmetic.
export default function ParticipantList({
  members,
  myUserId,
  splitType,
  selected,
  values,
  amounts,
  currency,
  errors,
  onToggle,
  onValueChange,
  onSelectAll,
  onClear,
}) {
  const field = VALUE_FIELDS[splitType];

  return (
    <div>
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-medium">Split between</h3>
        <div className="flex gap-1">
          <Button variant="ghost" size="sm" onClick={onSelectAll}>
            Select all
          </Button>
          <Button variant="ghost" size="sm" onClick={onClear}>
            Clear
          </Button>
        </div>
      </div>

      <ul className="mt-2 divide-y divide-line border-y border-line">
        {members.map((member) => {
          const isSelected = Boolean(selected[member.userId]);
          const amount = amounts[member.userId];
          const error = errors[member.userId];

          return (
            <li key={member.userId} className="py-3">
              <div className="flex items-center gap-3">
                <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => onToggle(member.userId)}
                    className="h-4 w-4 shrink-0 accent-accent"
                  />
                  <Avatar name={member.name} size="sm" />
                  <span className="truncate text-sm font-medium">
                    {member.name}
                    {member.userId === myUserId && <span className="font-normal text-muted"> (you)</span>}
                  </span>
                </label>

                {isSelected && field && (
                  <span className="flex items-center gap-1.5">
                    <input
                      type="text"
                      inputMode="decimal"
                      autoComplete="off"
                      aria-label={`${member.name} ${field.label}`}
                      aria-invalid={error ? 'true' : undefined}
                      placeholder={field.placeholder}
                      value={values[member.userId] ?? ''}
                      onChange={(event) => onValueChange(member.userId, event.target.value)}
                      className={cn(
                        'w-24 rounded-control border bg-paper px-3 py-1.5 text-right text-sm tabular-nums shadow-inset',
                        error ? 'border-negative' : 'border-line'
                      )}
                    />
                    {field.suffix && <span className="w-10 text-xs text-muted">{field.suffix}</span>}
                  </span>
                )}

                <span className="w-24 shrink-0 text-right text-sm font-semibold tabular-nums">
                  {isSelected && amount !== undefined ? formatMoney(amount, { currency }) : '—'}
                </span>
              </div>
              {error && <p className="mt-1.5 pl-7 text-sm text-negative">{error}</p>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}