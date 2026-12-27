import type { Proposal } from '../types';

export const blockPattern = /\[\[(شکل|جدول) (\d+)\]\]/g;
export const isMediaKey = (key: string) => /^(signatureImage|figure\d+)$/.test(key);
export function proposalImages(fields: Proposal['fields']) {
  return Object.entries(fields)
    .filter(([key, id]) => isMediaKey(key) && /^img_[\w-]+$/.test(id))
    .map(([, id]) => id);
}
export function readCells(raw: string): string[][] {
  try {
    const rows = JSON.parse(raw);
    if (
      Array.isArray(rows) &&
      rows.length > 0 &&
      rows.length <= 500 &&
      Array.isArray(rows[0]) &&
      rows[0].length > 0 &&
      rows[0].length <= 24 &&
      rows.every(
        (row) =>
          Array.isArray(row) &&
          row.length === rows[0].length &&
          row.every((cell) => typeof cell === 'string'),
      )
    )
      return rows;
  } catch {
    /* Invalid or incomplete imported data. */
  }
  return [];
}
