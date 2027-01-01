import { Unzip, UnzipInflate, strFromU8 } from 'fflate';
import type { ReferenceSheet } from './referenceImport';

const MAX_XML_BYTES = 24_000_000;
const MAX_COMPRESSED_BYTES = 8_000_000;
const MAX_ENTRIES = 100;
const MAX_SHEETS = 50;
const MAX_SHARED_STRINGS = 200_000;
const ALLOWED_ENTRY_RE =
  /^xl\/(?:workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/[^/]+\.xml)$/;
const WORKSHEET_PATH_RE = /^xl\/worksheets\/[^/]+\.xml$/;

function children(el: Document | Element, tag: string) {
  return Array.from(el.getElementsByTagNameNS('*', tag));
}
function richText(el: Element) {
  return children(el, 't')
    .filter((t) => t.parentElement?.localName !== 'rPh')
    .map((t) => t.textContent)
    .join('');
}

function concatChunks(chunks: Uint8Array[], total: number): Uint8Array {
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

export function normalizeWorksheetPath(target: string): string | null {
  if (!target || /[\x00-\x1f\\]/.test(target)) return null;
  const stripped = target.startsWith('/') ? target.slice(1) : 'xl/' + target.replace(/^\.\//, '');
  const parts = stripped.split('/');
  if (parts.some((p) => !p || p === '.' || p === '..')) return null;
  const normalized = parts.join('/');
  return WORKSHEET_PATH_RE.test(normalized) ? normalized : null;
}

// Read stored cell values only. Never evaluate formulas or follow external relationships.
export function readWorkbook(bytes: Uint8Array): ReferenceSheet[] {
  if (bytes.byteLength > MAX_COMPRESSED_BYTES) throw Error('workbook too large');
  const files: Record<string, Uint8Array> = Object.create(null);
  let entryCount = 0;
  let inflatedBytes = 0;
  let fatalError: Error | null = null;

  const unzip = new Unzip((file) => {
    if (fatalError) return;
    if (++entryCount > MAX_ENTRIES) {
      fatalError = Error('too many workbook entries');
      return;
    }
    if (!ALLOWED_ENTRY_RE.test(file.name) || file.name.includes('..') || Object.hasOwn(files, file.name)) {
      return;
    }
    const chunks: Uint8Array[] = [];
    let fileBytes = 0;
    file.ondata = (err, data, final) => {
      if (fatalError) return;
      if (err) {
        fatalError = Error('invalid workbook archive');
        return;
      }
      fileBytes += data.byteLength;
      inflatedBytes += data.byteLength;
      if (inflatedBytes > MAX_XML_BYTES) {
        fatalError = Error('workbook too large');
        return;
      }
      chunks.push(data);
      if (final) files[file.name] = concatChunks(chunks, fileBytes);
    };
    file.start();
  });
  unzip.register(UnzipInflate);
  unzip.push(bytes, true);
  if (fatalError) throw fatalError;

  function xml(path: string) {
    if (!Object.hasOwn(files, path)) throw Error('missing worksheet');
    const source = strFromU8(files[path]);
    if (/<!(?:DOCTYPE|ENTITY)\b/i.test(source)) throw Error('invalid XML');
    const root = new DOMParser().parseFromString(source, 'application/xml');
    if (children(root, 'parsererror').length) throw Error('invalid XML');
    return root;
  }

  const shared = Object.hasOwn(files, 'xl/sharedStrings.xml')
    ? children(xml('xl/sharedStrings.xml'), 'si')
    : [];
  if (shared.length > MAX_SHARED_STRINGS) throw Error('too many shared strings');
  const sharedTexts = shared.map(richText);

  const paths = new Map(
    children(xml('xl/_rels/workbook.xml.rels'), 'Relationship')
      .filter(
        (r) =>
          r.getAttribute('Type')?.endsWith('/worksheet') && r.getAttribute('TargetMode') !== 'External',
      )
      .map((r) => [r.getAttribute('Id'), r.getAttribute('Target') || '']),
  );

  const result: ReferenceSheet[] = [];
  const sheets = children(xml('xl/workbook.xml'), 'sheet');
  if (sheets.length > MAX_SHEETS) throw Error('too many sheets');

  for (const sheet of sheets) {
    const relation = Array.from(sheet.attributes).find((a) => a.localName === 'id');
    const target = paths.get(relation?.value || '');
    if (!target) continue;
    const path = normalizeWorksheetPath(target);
    if (!path) throw Error('invalid worksheet path');
    const rows: string[][] = [];
    for (const row of children(xml(path), 'row')) {
      const values: string[] = [];
      for (const cell of children(row, 'c')) {
        const kind = cell.getAttribute('t');
        const raw = children(cell, 'v')[0]?.textContent ?? '';
        let text = raw;
        if (kind === 'inlineStr') {
          text = richText(cell);
        } else if (kind === 's' && raw) {
          if (!/^\d+$/.test(raw)) continue;
          const sIdx = Number(raw);
          text = Number.isSafeInteger(sIdx) && sIdx >= 0 && sIdx < sharedTexts.length ? sharedTexts[sIdx] : '';
        }
        if (!text.trim() || kind === 'e') continue;
        const col = cell.getAttribute('r')?.match(/^[A-Z]{1,3}/)?.[0];
        if (cell.getAttribute('r') && /^[A-Z]{4,}/.test(cell.getAttribute('r')!)) {
          throw Error('too many columns');
        }
        const index = col
          ? Array.from(col).reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1
          : values.length;
        if (index < 0 || index > 511) throw Error('too many columns');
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
