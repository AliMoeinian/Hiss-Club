import { unzipSync, strFromU8 } from 'fflate';
import type { ReferenceSheet } from './referenceImport';

function children(el: Document | Element, tag: string) {
  return Array.from(el.getElementsByTagNameNS('*', tag));
}
function richText(el: Element) {
  return children(el, 't')
    .filter((t) => t.parentElement?.localName !== 'rPh')
    .map((t) => t.textContent)
    .join('');
}

// Read stored cell values only. Never evaluate formulas or follow external relationships.
export function readWorkbook(bytes: Uint8Array): ReferenceSheet[] {
  let size = 0;
  const files = unzipSync(bytes, {
    filter: (entry) => {
      if (
        !/^xl\/(?:workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/[^/]+\.xml)$/.test(
          entry.name,
        )
      )
        return false;
      size += entry.originalSize;
      if (size > 24000000) throw Error('workbook too large');
      return true;
    },
  });
  function xml(path: string) {
    if (!files[path]) throw Error('missing worksheet');
    const source = strFromU8(files[path]);
    if (/<!DOCTYPE/i.test(source)) throw Error('invalid XML');
    const root = new DOMParser().parseFromString(source, 'application/xml');
    if (children(root, 'parsererror').length) throw Error('invalid XML');
    return root;
  }
  const shared = files['xl/sharedStrings.xml']
    ? children(xml('xl/sharedStrings.xml'), 'si').map(richText)
    : [];
  const paths = new Map(
    children(xml('xl/_rels/workbook.xml.rels'), 'Relationship')
      .filter(
        (r) =>
          r.getAttribute('Type')?.endsWith('/worksheet') && r.getAttribute('TargetMode') !== 'External',
      )
      .map((r) => [r.getAttribute('Id'), r.getAttribute('Target') || '']),
  );
  const result: ReferenceSheet[] = [];
  for (const sheet of children(xml('xl/workbook.xml'), 'sheet')) {
    const relation = Array.from(sheet.attributes).find((a) => a.localName === 'id');
    const target = paths.get(relation?.value || '');
    if (!target) continue;
    const path = target.startsWith('/') ? target.slice(1) : 'xl/' + target.replace(/^\.\//, '');
    const rows: string[][] = [];
    for (const row of children(xml(path), 'row')) {
      const values: string[] = [];
      for (const cell of children(row, 'c')) {
        const kind = cell.getAttribute('t');
        const raw = children(cell, 'v')[0]?.textContent ?? '';
        const text =
          kind === 'inlineStr'
            ? richText(cell)
            : kind === 's' && raw
              ? (shared[Number(raw)] ?? '')
              : raw;
        if (!text.trim() || kind === 'e') continue;
        const col = cell.getAttribute('r')?.match(/^[A-Z]+/)?.[0];
        const index = col
          ? Array.from(col).reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1
          : values.length;
        if (index > 511) throw Error('too many columns');
        values[index] = text.trim();
      }
      if (values.length) rows.push(values);
      if (rows.length > 20000) throw Error('too many rows');
    }
    if (rows.length)
      result.push({ name: sheet.getAttribute('name') || String(result.length + 1), rows });
  }
  return result;
}
