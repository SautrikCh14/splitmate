import { SPLIT_METHODS } from '../../utils/expenseForm';
import { cn } from '../../utils/cn';

// Four choices drawn as one segmented control. Underneath they are radio buttons,
// so the arrow keys work and screen readers announce them as a group.
export default function SplitMethodPicker({ value, onChange }) {
  return (
    <fieldset>
      <legend className="mb-1.5 block text-sm font-medium">Split</legend>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {SPLIT_METHODS.map((method) => {
          const checked = value === method.value;
          return (
            <label
              key={method.value}
              className={cn(
                'flex cursor-pointer items-center justify-center rounded-control border px-3 py-2.5 text-sm font-medium transition',
                'focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent',
                checked
                  ? 'border-accent bg-paper text-accent-strong shadow-inset'
                  : 'border-line text-muted hover:bg-accent-soft hover:text-ink'
              )}
            >
              <input
                type="radio"
                name="split-method"
                value={method.value}
                checked={checked}
                onChange={() => onChange(method.value)}
                className="sr-only"
              />
              {method.label}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}