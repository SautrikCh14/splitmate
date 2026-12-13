import { describe, it, expect } from 'vitest';
import { CSV_BOM, escapeCell, neutralizeFormula, toCsv } from '../../src/utils/csv.js';

function parseCsv(text) {
  const body = text.startsWith(CSV_BOM) ? text.slice(CSV_BOM.length) : text;
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < body.length; i += 1) {
    const char = body[i];
    if (quoted) {
      if (char === '"' && body[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === ',') {
      row.push(cell);
      cell = '';
    } else if (char === '\r' && body[i + 1] === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      i += 1;
    } else cell += char;
  }
  return rows;
}

describe('formula protection', () => {
  it('prefixes anything a spreadsheet would run as a formula', () => {
    for (const text of ['=1+1', '+44 20 7946 0958', '-2+3', '@SUM(A1)', '\t=1', '\r=1', '=HYPERLINK("http://evil.example","click")', '=cmd|\' /C calc\'!A0']) {
      expect(neutralizeFormula(text), text).toBe(`'${text}`);
    }
  });

  it('leaves ordinary text alone', () => {
    for (const text of ['Beach shack dinner', '150.50', '2026-11-10', 'a=b', 'x+y', 'email@example.com', '', ' =1']) {
      expect(neutralizeFormula(text), text).toBe(text);
    }
  });

  it('protects the cell even when it also needs quoting', () => {
    expect(escapeCell('=SUM(1,2)')).toBe('"\'=SUM(1,2)"');
    expect(escapeCell('-note, with comma')).toBe('"\'-note, with comma"');
  });
});

describe('cell quoting', () => {
  it('quotes commas, quotes and line breaks, and doubles inner quotes', () => {
    expect(escapeCell('a,b')).toBe('"a,b"');
    expect(escapeCell('say "hi"')).toBe('"say ""hi"""');
    expect(escapeCell('line one\nline two')).toBe('"line one\nline two"');
    expect(escapeCell('plain')).toBe('plain');
  });

  it('turns nothing into an empty cell, and numbers into text', () => {
    expect(escapeCell(null)).toBe('');
    expect(escapeCell(undefined)).toBe('');
    expect(escapeCell(0)).toBe('0');
    expect(escapeCell(15050)).toBe('15050');
  });
});

describe('whole files', () => {
  it('starts with a byte-order mark so Excel reads rupee signs and accents, and ends each row with CRLF', () => {
    const csv = toCsv(['Name', 'Amount'], [['Alex', '1.00']]);
    expect(csv.startsWith(CSV_BOM)).toBe(true);
    expect(csv).toBe(`${CSV_BOM}Name,Amount\r\nAlex,1.00\r\n`);
  });

  it('handles a file with no data rows', () => {
    expect(toCsv(['A', 'B'], [])).toBe(`${CSV_BOM}A,B\r\n`);
  });

  it('reads back exactly what was written, for any text (2,000 random tables)', () => {
    let state = 99;
    const next = () => ((state = (state * 1664525 + 1013904223) >>> 0) / 4294967296);
    const pieces = ['a', 'B', '7', ' ', ',', '"', '\n', '\r\n', '=', '+', '-', '@', '\t', "'", 'é', '₹', '😀', 'x,y', '""'];
    const text = (max) => Array.from({ length: Math.floor(next() * max) }, () => pieces[Math.floor(next() * pieces.length)]).join('');

    for (let run = 0; run < 2000; run += 1) {
      const columns = 1 + Math.floor(next() * 5);
      const rows = Array.from({ length: 1 + Math.floor(next() * 5) }, () => Array.from({ length: columns }, () => text(8)));
      const parsed = parseCsv(toCsv(Array.from({ length: columns }, (_, i) => `H${i}`), rows));

      expect(parsed).toHaveLength(rows.length + 1);
      rows.forEach((row, rowIndex) => {
        row.forEach((cell, cellIndex) => {
          expect(parsed[rowIndex + 1][cellIndex], JSON.stringify(cell)).toBe(neutralizeFormula(cell));
        });
      });
    }
  });

  it('never leaves a cell that begins with a formula character', () => {
    let state = 7;
    const next = () => ((state = (state * 1664525 + 1013904223) >>> 0) / 4294967296);
    const starts = ['=', '+', '-', '@', '\t', '\r'];
    for (let run = 0; run < 1000; run += 1) {
      const cell = `${starts[Math.floor(next() * starts.length)]}${'x'.repeat(Math.floor(next() * 5))}`;
      const parsed = parseCsv(toCsv(['H'], [[cell]]));
      expect(/^[=+\-@\t\r]/.test(parsed[1][0]), JSON.stringify(cell)).toBe(false);
    }
  });
});