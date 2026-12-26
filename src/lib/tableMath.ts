import type { TableMathOp, TableSummaryConfig } from '../types';
import { toEnglishDigits, toPersianDigits } from './persianPolish';

export const MATH_OP_LABELS: Record<TableMathOp, string> = {
  none: '—',
  sum: 'جمع',
  avg: 'میانگین',
  min: 'کمینه',
  max: 'بیشینه',
  count: 'تعداد',
};

/**
 * Parse Persian/English formatted number safely (handles commas, Arabic decimal ٫, Persian digits).
 */
export function parseNumericCell(raw: string): number | null {
  if (!raw) return null;
  let s = toEnglishDigits(raw)
    .replace(/٫/g, '.')
    .replace(/[,٬،\s]/g, '')
    .replace(/[٪%]/g, '')
    .trim();
  // Strip trailing Persian currency/unit labels like تومان, ریال, متر, kg
  s = s.replace(/[^\d.\-+]+$/g, '').replace(/^[^\d.\-+]+/g, '');
  if (!s || s === '-' || s === '+') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function formatPersianNumber(n: number): string {
  const rounded = Math.round(n * 100) / 100;
  const formatted = rounded.toLocaleString('en-US', {
    maximumFractionDigits: 2,
  });
  return toPersianDigits(formatted).replace(/,/g, '٬');
}

export function computeColumnMath(
  rows: string[][],
  colIdx: number,
  op: TableMathOp,
  excludedRows: number[] = [],
): string {
  if (op === 'none') return '';
  const excludedSet = new Set(excludedRows);
  const activeNums: number[] = [];
  let nonEmptyCount = 0;

  rows.forEach((r, rIdx) => {
    if (excludedSet.has(rIdx)) return;
    const cell = (r[colIdx] || '').trim();
    if (cell) nonEmptyCount++;
    const num = parseNumericCell(cell);
    if (num !== null) activeNums.push(num);
  });

  if (op === 'count') {
    return `${MATH_OP_LABELS.count}: ${toPersianDigits(activeNums.length > 0 ? activeNums.length : nonEmptyCount)}`;
  }

  if (activeNums.length === 0) return '—';

  if (op === 'sum') {
    const total = activeNums.reduce((a, b) => a + b, 0);
    return `${MATH_OP_LABELS.sum}: ${formatPersianNumber(total)}`;
  }
  if (op === 'avg') {
    const avg = activeNums.reduce((a, b) => a + b, 0) / activeNums.length;
    return `${MATH_OP_LABELS.avg}: ${formatPersianNumber(avg)}`;
  }
  if (op === 'min') {
    return `${MATH_OP_LABELS.min}: ${formatPersianNumber(Math.min(...activeNums))}`;
  }
  if (op === 'max') {
    return `${MATH_OP_LABELS.max}: ${formatPersianNumber(Math.max(...activeNums))}`;
  }
  return '';
}

export function getSummaryRowValues(
  headersLen: number,
  rows: string[][],
  summary?: TableSummaryConfig,
): string[] | null {
  if (!summary?.enabled) return null;
  const values: string[] = [];
  for (let c = 0; c < headersLen; c++) {
    const op = summary.ops[c] || 'none';
    values.push(computeColumnMath(rows, c, op, summary.excludedRows || []));
  }
  return values;
}
