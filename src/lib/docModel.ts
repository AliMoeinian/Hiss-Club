import type { DocNode, FootnoteEntry, ParsedTable, ReferenceEntry, WritingDoc } from '../types';
import { parseDocumentBlocks } from './markdown';
import { getSummaryRowValues } from './tableMath';

export function makeNodeId(prefix = 'n'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-4)}`;
}

/**
 * Convert legacy Markdown `content` string into visual editable `DocNode[]` + `FootnoteEntry[]`.
 * Ensures existing documents and pasted raw LaTeX/Markdown automatically become live visual blocks!
 */
export function markdownToDocStructure(content: string): {
  nodes: DocNode[];
  footnotes: FootnoteEntry[];
  references: ReferenceEntry[];
} {
  const parsed = parseDocumentBlocks(content || '');
  const references = parsed.references.map((r) => ({ id: 'ref_' + r.num, text: r.text }));
  const numbers = new Set(parsed.references.map((r) => r.num));
  const cite = (value: string) =>
    value.replace(/\[(\d+)\]/g, (raw, n) => (numbers.has(n) ? '[@ref_' + n + ']' : raw));
  const footnotes: FootnoteEntry[] = parsed.footnotes.map((f) => ({
    id: f.key,
    text: f.text,
  }));

  const nodes: DocNode[] = [];
  for (const b of parsed.blocks) {
    if (b.type === 'paragraph') {
      nodes.push({ id: makeNodeId('p'), type: 'paragraph', text: b.lines.join('\n') });
    } else if (b.type === 'heading') {
      nodes.push({ id: makeNodeId('h'), type: 'heading', level: b.level, text: b.text });
    } else if (b.type === 'blockquote') {
      nodes.push({ id: makeNodeId('q'), type: 'blockquote', text: b.text });
    } else if (b.type === 'list') {
      const text =
        b.nestedItems
          ?.map(
            (item, i) =>
              '  '.repeat(item.level) + (item.ordered ? String(i + 1) + '. ' : '- ') + item.text,
          )
          .join('\n') ??
        b.items.map((it, idx) => (b.ordered ? `${idx + 1}. ${it}` : `- ${it}`)).join('\n');
      nodes.push({ id: makeNodeId('p'), type: 'paragraph', text });
    } else if (b.type === 'hr') {
      nodes.push({ id: makeNodeId('p'), type: 'paragraph', text: '---' });
    } else if (b.type === 'image') {
      nodes.push({
        id: makeNodeId('img'),
        type: 'image',
        src: b.src,
        caption: b.caption,
        captionPosition: b.captionPosition,
      });
    } else if (b.type === 'table') {
      nodes.push({ id: makeNodeId('tbl'), type: 'table', table: b.table });
    }
  }

  if (nodes.length === 0) {
    nodes.push({ id: makeNodeId('p'), type: 'paragraph', text: '' });
  }
  if (references.length)
    for (const n of nodes) {
      if ('text' in n) n.text = cite(n.text);
      else if (n.type === 'image') n.caption = cite(n.caption);
      else {
        n.table.caption = cite(n.table.caption);
        n.table.headers = n.table.headers.map(cite);
        n.table.rows = n.table.rows.map((r) => r.map(cite));
      }
    }
  return { nodes, footnotes, references };
}

/**
 * Serialize `DocNode[]` + `FootnoteEntry[]` cleanly back to canonical Markdown
 * (used for `.md` export, `.docx` export, word counting, sharing, and print preview).
 */
export function docStructureToMarkdown(
  nodes: DocNode[],
  footnotes: FootnoteEntry[],
  references: ReferenceEntry[] = [],
): string {
  // Build ordered footnote numbering map based on appearance inside nodes
  const orderedIds: string[] = [];
  const register = (id: string) => {
    if (!orderedIds.includes(id)) orderedIds.push(id);
  };

  const re = /\[\^([^\]]+)\]/g;
  for (const n of nodes) {
    const str =
      n.type === 'paragraph' || n.type === 'heading' || n.type === 'blockquote'
        ? n.text
        : n.type === 'image'
          ? n.caption
          : n.type === 'table'
            ? [n.table.caption, ...n.table.headers, ...n.table.rows.flat()].join(' ')
            : '';
    let m: RegExpExecArray | null;
    while ((m = re.exec(str)) !== null) register(m[1].trim());
  }
  for (const f of footnotes) register(f.id);

  const idToNum = new Map<string, string>();
  orderedIds.forEach((id, idx) => idToNum.set(id, String(idx + 1)));

  // Reference numbering STRICTLY follows user's dragged order in `references[]`!
  const refIdToNum = new Map<string, number>();
  references.forEach((r, idx) => refIdToNum.set(r.id, idx + 1));

  const remapRefs = (s: string) =>
    s
      .replace(/\[\^([^\]]+)\]/g, (_, rawId) => `[^${idToNum.get(rawId.trim()) || rawId}]`)
      .replace(/\[@([^\]]+)\]/g, (_, rawRefId) => {
        const n = refIdToNum.get(rawRefId.trim());
        return n ? `[${n}]` : '';
      });

  const parts: string[] = [];
  for (const n of nodes) {
    if (n.type === 'paragraph') {
      if (n.text.trim()) parts.push(remapRefs(n.text));
    } else if (n.type === 'heading') {
      parts.push(`${'#'.repeat(n.level)} ${remapRefs(n.text)}`);
    } else if (n.type === 'blockquote') {
      parts.push(`> ${remapRefs(n.text)}`);
    } else if (n.type === 'image') {
      const cap = remapRefs(n.caption);
      if (n.captionPosition === 'top') {
        parts.push(`:::figure-top\n![${cap}](${n.src})\n:::`);
      } else {
        parts.push(`![${cap}](${n.src})`);
      }
    } else if (n.type === 'table') {
      const t = n.table;
      const cleanCell = (c: string) =>
        remapRefs(c).replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\r?\n/g, '\\n').trim() || ' ';
      const header = `| ${t.headers.map(cleanCell).join(' | ')} |`;
      const sep = `| ${t.headers.map((_, i) => (t.aligns[i] === 'left' ? '---:' : t.aligns[i] === 'center' ? ':---:' : '---')).join(' | ')} |`;
      const rows = t.rows.map(
        (r) => `| ${t.headers.map((_, i) => cleanCell(r[i] || '')).join(' | ')} |`,
      );
      const sumValues = getSummaryRowValues(t.headers.length, t.rows, t.summary);
      const summaryLine =
        sumValues && sumValues.some(Boolean)
          ? `\n:::summary | ${sumValues.map((v) => v || ' ').join(' | ')} |`
          : '';
      const md = [header, sep, ...rows].join('\n') + summaryLine;
      const cap = t.caption.trim() ? ` ${remapRefs(t.caption.trim())}` : '';
      const posSuffix = t.captionPosition === 'bottom' ? '-bottom' : '';
      if (t.style === 'normal' && !t.caption.trim() && !summaryLine && !posSuffix) {
        parts.push(md);
      } else {
        parts.push(`:::table-${t.style || 'latex'}${posSuffix}${cap}\n${md}\n:::`);
      }
    }
  }

  // Append active footnote definitions numbered 1, 2, 3...
  const fnLines: string[] = [];
  const fnMap = new Map(footnotes.map((f) => [f.id, f.text]));
  for (const id of orderedIds) {
    const txt = (fnMap.get(id) ?? '').trim();
    if (fnMap.has(id)) {
      fnLines.push(`[^${idToNum.get(id)}]: ${txt}`);
    }
  }
  if (fnLines.length > 0) {
    parts.push(fnLines.join('\n'));
  }

  // Append references section in EXACT dragged order!
  if (references.length > 0) {
    const refLines = references.map((r, idx) => `[@${idx + 1}]: ${r.text.trim()}`);
    parts.push(refLines.join('\n'));
  }

  return parts.join('\n\n');
}

/**
 * Compute live reference map directly from dragged order of `references[]`
 */
export function getReferenceNumMap(references: ReferenceEntry[]): Map<string, number> {
  const m = new Map<string, number>();
  references.forEach((r, idx) => m.set(r.id, idx + 1));
  return m;
}

/**
 * Compute live sequential footnote ordering (1, 2, 3...) based on exact appearance in nodes.
 */
export function getOrderedFootnotes(
  nodes: DocNode[],
  footnotes: FootnoteEntry[],
): { ordered: Array<{ id: string; num: number; text: string }>; numById: Map<string, number> } {
  const seen: string[] = [];
  const re = /\[\^([^\]]+)\]/g;
  for (const n of nodes) {
    const value =
      n.type === 'image'
        ? n.caption
        : n.type === 'table'
          ? [n.table.caption, ...n.table.headers, ...n.table.rows.flat()].join(' ')
          : n.text;
    let m: RegExpExecArray | null;
    while ((m = re.exec(value)) !== null) {
      const key = m[1].trim();
      if (!seen.includes(key)) seen.push(key);
    }
  }
  for (const f of footnotes) {
    if (!seen.includes(f.id)) seen.push(f.id);
  }
  const fnText = new Map(footnotes.map((f) => [f.id, f.text]));
  const numById = new Map<string, number>();
  const ordered = seen
    .filter((id) => fnText.has(id))
    .map((id, idx) => {
      const num = idx + 1;
      numById.set(id, num);
      return { id, num, text: fnText.get(id) || '' };
    });
  return { ordered, numById };
}

/**
 * Parse a pasted raw LaTeX `\begin{table}...\begin{tabular}` snippet into a live ParsedTable.
 */
export function tryParsePastedLatexTable(raw: string): ParsedTable | null {
  if (!/\\begin\{(table|tabular)\}/.test(raw)) return null;
  const parsed = parseDocumentBlocks(raw);
  const firstTable = parsed.blocks.find((b) => b.type === 'table');
  return firstTable && firstTable.type === 'table' ? firstTable.table : null;
}

export function ensureDocStructure(doc: WritingDoc): {
  nodes: DocNode[];
  footnotes: FootnoteEntry[];
  references: ReferenceEntry[];
} {
  if (doc.nodes && doc.nodes.length > 0) {
    return {
      nodes: doc.nodes,
      footnotes: doc.footnotes || [],
      references: doc.references || [],
    };
  }
  const parsed = markdownToDocStructure(doc.content || '');
  return { ...parsed, references: parsed.references.length ? parsed.references : doc.references || [] };
}

/**
 * Compute hierarchical academic section numbers (e.g. "1", "1.1", "1.2", "1.1.1")
 * strictly for Article Mode heading blocks. Never mutates heading text.
 */
export function computeSectionNumberMap(nodes: DocNode[]): Map<string, string> {
  const map = new Map<string, string>();
  let l1 = 0;
  let l2 = 0;
  let l3 = 0;
  for (const n of nodes) {
    if (n.type !== 'heading') continue;
    if (n.level === 1) {
      l1++;
      l2 = 0;
      l3 = 0;
      map.set(n.id, String(l1));
    } else if (n.level === 2) {
      if (l1 === 0) l1 = 1;
      l2++;
      l3 = 0;
      map.set(n.id, `${l1}.${l2}`);
    } else {
      if (l1 === 0) l1 = 1;
      if (l2 === 0) l2 = 1;
      l3++;
      map.set(n.id, `${l1}.${l2}.${l3}`);
    }
  }
  return map;
}
