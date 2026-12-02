

export const MAX_MINOR_UNITS = 1_000_000_000; // the server's limit: 10,000,000.00

// 15050 -> "150.50"
export function toInputText(minorUnits) {
  return `${Math.floor(minorUnits / 100)}.${String(minorUnits % 100).padStart(2, '0')}`;
}

const COMMA_MESSAGE = 'Use digits and a decimal point only, for example 1250.50';

// Reads "150", "150.5", "150.50", ".5" or "150." as digits and at most two decimals.
// Returns { value } in hundredths, or { error } with a message to show the person.
function parseHundredths(text, { max, noun, example, tooBig }) {
  const raw = String(text ?? '').trim();
  if (raw === '') return { error: `Enter ${noun}` };
  if (raw.includes(',')) return { error: COMMA_MESSAGE };
  if (/^\d*\.\d{3,}$/.test(raw)) return { error: 'Use at most two decimal places' };

  const match = /^(\d*)(?:\.(\d{0,2}))?$/.exec(raw);
  if (!match || (match[1] === '' && !match[2])) return { error: `Enter ${noun}, for example ${example}` };
  if (match[1].length > 10) return { error: tooBig };

  const value = Number(match[1] || '0') * 100 + Number((match[2] ?? '').padEnd(2, '0'));
  if (value > max) return { error: tooBig };
  return { value };
}

// An amount of money, as whole minor units.
export function parseMoney(text) {
  const result = parseHundredths(text, {
    max: MAX_MINOR_UNITS,
    noun: 'an amount',
    example: '150.50',
    tooBig: `The largest amount is ${toInputText(MAX_MINOR_UNITS)}`,
  });
  return result.error ? { error: result.error } : { minorUnits: result.value };
}

// A percentage such as "33.33", as hundredths of a percent (3333).
export function parsePercent(text) {
  const result = parseHundredths(text, {
    max: 10_000,
    noun: 'a percentage',
    example: '33.33',
    tooBig: 'A percentage can be at most 100',
  });
  return result.error ? { error: result.error } : { basisPoints: result.value };
}

// A whole number of shares, 1 to 1000.
export function parseShares(text) {
  const raw = String(text ?? '').trim();
  if (!/^\d+$/.test(raw) || raw.length > 4 || Number(raw) < 1 || Number(raw) > 1000) {
    return { error: 'Shares must be a whole number from 1 to 1000' };
  }
  return { shares: Number(raw) };
}
export function formatPercent(basisPoints) {
  return `${Math.floor(basisPoints / 100)}.${String(basisPoints % 100).padStart(2, '0')}%`;
}