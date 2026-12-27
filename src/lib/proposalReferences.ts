import type { Proposal } from '../types';

export const referenceLabel = (n: number) => '[' + n.toLocaleString('fa', { useGrouping: false }) + ']';
export const referenceLines = (raw = '') => raw.split(/\r\n?|\n/);
export function referenceText(line: string) {
  return line.replace(/^[\s\u200e\u200f]*\[\s*[0-9۰-۹٠-٩]+\s*\][\s\u200e\u200f]*/, '').trim();
}
export const isReference = (line: string) =>
  !!referenceText(line.replace(/\[\[(?:شکل|جدول) \d+\]\]/g, ''));

export function referenceNumbers(lines: string[]) {
  let n = 0;
  return lines.map((line) => (isReference(line) ? ++n : 0));
}

// Track old row positions, not text, so identical sources can move independently.
export function updateReferences(
  fields: Proposal['fields'],
  key: string,
  rows: { old: number; text: string }[],
) {
  const before = referenceNumbers(referenceLines(fields[key]));
  const after = referenceNumbers(rows.map((r) => r.text));
  const numbers = new Map<number, number>();
  before.forEach((n) => {
    if (n) numbers.set(n, 0);
  });
  rows.forEach((r, i) => {
    if (before[r.old]) numbers.set(before[r.old], after[i]);
  });
  const next = { ...fields, [key]: rows.map((r) => r.text).join('\n') };
  if ([...numbers].every(([a, b]) => a === b)) return next;
  for (const k of Object.keys(fields)) {
    if (k === key || !/^(answer|fn)\d+$/.test(k)) continue;
    next[k] = fields[k].replace(/\[([0-9۰-۹٠-٩]+)\]/g, (match, digits: string) => {
      const old = Number(digits.replace(/[۰-۹٠-٩]/g, (d) => String(d.charCodeAt(0) % 16)));
      const value = numbers.get(old);
      return value === undefined ? match : value ? referenceLabel(value) : '';
    });
  }
  return next;
}
