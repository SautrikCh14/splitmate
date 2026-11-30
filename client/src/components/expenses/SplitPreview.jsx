import { formatMoney } from '../../utils/formatMoney';

// What the server says the split will be. Shown as plain text in a polite live region,
// so people using a screen reader hear it update.
export default function SplitPreview({ status, preview, message, currency, splitType }) {
  let body;

  if (status === 'idle') {
    body = <p className="text-sm text-muted">Enter an amount and choose who to split with to see the split.</p>;
  } else if (status === 'loading') {
    body = <p className="text-sm text-muted">Updating the preview…</p>;
  } else if (status === 'error') {
    body = (
      <p role="alert" className="text-sm text-negative">
        {message}
      </p>
    );
  } else {
    body = (
      <>
        <ul className="divide-y divide-line border-y border-line">
          {preview.splits.map((split) => (
            <li key={split.userId} className="flex items-center justify-between gap-4 py-2 text-sm">
              <span className="truncate">{split.name}</span>
              <span className="flex items-center gap-3">
                {split.percentage !== null && (
                  <span className="text-xs text-muted">
                    {Math.floor(split.percentage / 100)}.{String(split.percentage % 100).padStart(2, '0')}%
                  </span>
                )}
                {split.shares !== null && (
                  <span className="text-xs text-muted">
                    {split.shares} {split.shares === 1 ? 'share' : 'shares'}
                  </span>
                )}
                <span className="font-semibold tabular-nums">{formatMoney(split.amount, { currency })}</span>
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-2 flex justify-between text-sm font-semibold">
          <span>Total</span>
          <span className="tabular-nums">{formatMoney(preview.amount, { currency })}</span>
        </p>
        {splitType !== 'EXACT' && (
          <p className="mt-2 text-xs text-muted">
            Amounts are rounded to the paisa. Any leftover paise go to the people who joined the group first.
          </p>
        )}
      </>
    );
  }

  return (
    <section aria-label="Split preview" aria-live="polite" className="rounded-control border border-line p-4">
      <h3 className="mb-3 text-xs font-semibold uppercase tracking-widest text-muted">Preview</h3>
      {body}
    </section>
  );
}