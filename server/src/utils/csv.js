export const CSV_BOM = '\uFEFF';

const FORMULA_START = /^[=+\-@\t\r]/;

export function neutralizeFormula(text) {
  return FORMULA_START.test(text) ? `'${text}` : text;
}

export function escapeCell(value) {
  if (value === null || value === undefined) return '';
  const text = neutralizeFormula(String(value));
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function toCsv(headers, rows) {
  const lines = [headers, ...rows].map((row) => row.map(escapeCell).join(','));
  return `${CSV_BOM}${lines.join('\r\n')}\r\n`;
}