import { cn } from '../../utils/cn';

// Shown only when a person has groups in more than one currency, because rupees and dollars
// are never added together.
export default function CurrencySwitch({ currencies, value, onChange }) {
  if (currencies.length < 2) return null;

  return (
    <fieldset>
      <legend className="sr-only">Currency</legend>
      <div className="inline-flex gap-1 rounded-control border border-line p-1">
        {currencies.map((currency) => (
          <label
            key={currency}
            className={cn(
              'cursor-pointer rounded-control px-3 py-1 text-sm font-medium transition focus-within:outline-2 focus-within:outline-accent',
              currency === value ? 'bg-accent-soft text-accent-strong' : 'text-muted hover:text-ink'
            )}
          >
            <input
              type="radio"
              name="currency"
              value={currency}
              checked={currency === value}
              onChange={() => onChange(currency)}
              className="sr-only"
            />
            {currency}
          </label>
        ))}
      </div>
    </fieldset>
  );
}