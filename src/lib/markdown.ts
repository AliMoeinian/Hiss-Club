import type { ParsedTable, StoredImage, TableStyle } from '../types';
import { getFontOption, splitFontSpans, stripFontMarkers } from './fonts';
import { toEnglishDigits, toPersianDigits } from './persianPolish';

export interface NestedListItem {
  text: string;
  level: 0 | 1 | 2;
  ordered: boolean;
}

export type DocBlock =
  | { type: 'heading'; level: 1 | 2 | 3; text: string }
  | { type: 'paragraph'; lines: string[] }
  | { type: 'blockquote'; text: string }
  | { type: 'list'; ordered: boolean; items: string[]; nestedItems?: NestedListItem[] }
  | { type: 'hr' }
  | { type: 'image'; src: string; caption: string; figureNum: number; captionPosition?: 'top' | 'bottom' }
  | { type: 'table'; table: ParsedTable; tableNum: number };

export interface FootnoteItem {
  key: string;
  enNumber: string; // STRICT rule: English digit in footnote list!
  faNumber: string; // STRICT rule: Persian digit inside body text!
  text: string;
}

export interface ReferenceItem {
  num: string;
  faNum: string;
  text: string;
}

export interface ParsedDocument {
  blocks: DocBlock[];
  footnotes: FootnoteItem[];
  references: ReferenceItem[];
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function parseAlignRow(sepLine: string): Array<'right' | 'center' | 'left'> {
  return sepLine
    .trim()
    .replace(/^\||\|$/g, '')
    .split('|')
    .map((cell) => {
      const c = cell.trim();
      if (c.startsWith(':') && c.endsWith(':')) return 'center';
      if (c.startsWith(':')) return 'right'; // RTL start
      if (c.endsWith(':')) return 'left';
      return 'right';
    });
}

function splitMdRow(line: string): string[] {
  const cells = [''];
  const raw = line.trim().replace(/^\||\|$/g, '');
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] === '|') cells.push('');
    else if (raw[i] === '\\' && ['\\','|','n'].includes(raw[i+1])) {
      const c = raw[++i];
      cells[cells.length-1] += c === 'n' ? '\n' : c;
    } else cells[cells.length-1] += raw[i];
  }
  return cells.map(cell => cell.trim());
}

function isMdSepRow(line: string): boolean {
  const t = line.trim();
  return /^\|?(\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?$/.test(t);
}

/**
 * Parse raw pasted LaTeX `\begin{table}...\begin{tabular}{lcr}...\end{tabular}\end{table}`
 * into our clean academic booktabs ParsedTable structure!
 */
function parseRawLatexTable(block: string): ParsedTable | null {
  const capMatch = block.match(/\\caption\{([^}]*)\}/);
  const caption = capMatch ? capMatch[1].trim() : '';

  const tabMatch = block.match(/\\begin\{tabular\}\{([^}]*)\}([\s\S]*?)\\end\{tabular\}/);
  if (!tabMatch) return null;

  const colSpec = tabMatch[1].replace(/[|@{} ]/g, '').toLowerCase();
  const aligns: Array<'right' | 'center' | 'left'> = colSpec.split('').map((ch) => {
    if (ch === 'c') return 'center';
    if (ch === 'l') return 'left';
    return 'right';
  });

  const body = tabMatch[2]
    .replace(/\\(toprule|midrule|bottomrule|hline|centering|small|footnotesize)/g, '')
    .trim();

  const rawRows = body
    .split(/\\\\/)
    .map((r) => r.trim())
    .filter(Boolean);

  if (rawRows.length === 0) return null;
  const parsedRows = rawRows.map((r) => r.split('&').map((c) => c.trim()));
  const headers = parsedRows[0];
  const rows = parsedRows.slice(1);
  return {
    style: 'latex',
    caption,
    headers,
    rows,
    aligns: aligns.length === headers.length ? aligns : headers.map(() => 'right'),
  };
}

/**
 * Parse full document into structured blocks + ordered footnotes.
 * Shared identically by HTML Preview, Print A4 PDF, Shared Reading View, and `.docx` Exporter!
 */
export function parseDocumentBlocks(source: string): ParsedDocument {
  const lines = source.replace(/\r\n/g, '\n').split('\n');

  // Pass 1: Collect footnote definitions `[^1]: متن پاورقی` AND reference definitions `[@1]: متن منبع`
  const fnDefs = new Map<string, string>();
  const references: ReferenceItem[] = [];
  const bodyLines: string[] = [];
  for (const line of lines) {
    const def = line.match(/^\[\^([^\]]+)\]:\s*(.+)$/);
    const refDef = line.match(/^\[@(\d+)\]:\s*(.*)$/);
    if (def) {
      fnDefs.set(def[1].trim(), def[2].trim());
    } else if (refDef) {
      const n = refDef[1].trim();
      references.push({
        num: n,
        faNum: toPersianDigits(n),
        text: refDef[2].trim(),
      });
    } else {
      bodyLines.push(line);
    }
  }

  // Pass 2: Register footnote references in order of appearance
  const fnOrder: string[] = [];
  const registerFnKey = (key: string) => {
    const clean = key.trim();
    if (!fnOrder.includes(clean)) fnOrder.push(clean);
  };
  for (const line of bodyLines) {
    const re = /\[\^([^\]]+)\]/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(line)) !== null) {
      registerFnKey(m[1]);
    }
  }
  // Include any orphan defined footnotes at end so nothing gets lost
  for (const k of fnDefs.keys()) {
    registerFnKey(k);
  }

  const footnotes: FootnoteItem[] = fnOrder.map((key, idx) => {
    const num = idx + 1;
    return {
      key,
      enNumber: toEnglishDigits(String(num)),
      faNumber: toPersianDigits(num),
      text: fnDefs.get(key) || '',
    };
  });

  // Pass 3: Parse structured blocks
  const blocks: DocBlock[] = [];
  let i = 0;
  let figureCount = 0;
  let tableCount = 0;
  let paraBuf: string[] = [];

  const flushPara = () => {
    if (paraBuf.length > 0) {
      blocks.push({ type: 'paragraph', lines: paraBuf });
      paraBuf = [];
    }
  };

  while (i < bodyLines.length) {
    const line = bodyLines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      flushPara();
      i++;
      continue;
    }

    // Raw LaTeX Table block `\begin{table}` or `\begin{tabular}`
    if (/^\\begin\{(table|tabular)\}/.test(trimmed)) {
      flushPara();
      const endTag = trimmed.startsWith('\\begin{table}') ? '\\end{table}' : '\\end{tabular}';
      const buf = [line];
      i++;
      while (i < bodyLines.length && !buf[buf.length - 1].includes(endTag)) {
        buf.push(bodyLines[i]);
        i++;
      }
      const parsed = parseRawLatexTable(buf.join('\n'));
      if (parsed) {
        tableCount++;
        blocks.push({ type: 'table', table: parsed, tableNum: tableCount });
      }
      continue;
    }

    // HissClub table container (`:::table-latex|normal|zebra|minimal|editorial[-bottom]`)
    if (/^:::table-(latex|normal|zebra|minimal|editorial)(-bottom)?\b/.test(trimmed)) {
      flushPara();
      const headMatch = trimmed.match(/^:::table-(latex|normal|zebra|minimal|editorial)(-bottom)?\s*(.*)$/);
      const style = (headMatch?.[1] || 'latex') as TableStyle;
      const captionPosition: 'top' | 'bottom' = headMatch?.[2] ? 'bottom' : 'top';
      const caption = (headMatch?.[3] || '').trim();
      const inner: string[] = [];
      let summaryRowCells: string[] | undefined;
      i++;
      while (i < bodyLines.length && bodyLines[i].trim() !== ':::') {
        const lineT = bodyLines[i].trim();
        if (lineT.startsWith(':::summary')) {
          summaryRowCells = splitMdRow(lineT.replace(/^:::summary\s*/, ''));
        } else if (lineT) {
          inner.push(bodyLines[i]);
        }
        i++;
      }
      i++; // skip closing :::
      if (inner.length >= 2 && isMdSepRow(inner[1])) {
        const headers = splitMdRow(inner[0]);
        const aligns = parseAlignRow(inner[1]);
        const rows = inner.slice(2).map(splitMdRow);
        tableCount++;
        blocks.push({
          type: 'table',
          table: {
            style,
            caption,
            captionPosition,
            headers,
            rows,
            aligns,
            summary: summaryRowCells
              ? { enabled: true, ops: [], excludedRows: [] }
              : undefined,
            ...(summaryRowCells ? { _computedSummary: summaryRowCells } : {}),
          } as ParsedTable,
          tableNum: tableCount,
        });
      }
      continue;
    }

    // Standard Markdown Table (`| a | b |` followed by `| --- | --- |`)
    if (
      trimmed.includes('|') &&
      i + 1 < bodyLines.length &&
      isMdSepRow(bodyLines[i + 1])
    ) {
      flushPara();
      const headers = splitMdRow(line);
      const aligns = parseAlignRow(bodyLines[i + 1]);
      const rows: string[][] = [];
      i += 2;
      while (i < bodyLines.length && bodyLines[i].trim().includes('|') && bodyLines[i].trim() !== '') {
        rows.push(splitMdRow(bodyLines[i]));
        i++;
      }
      tableCount++;
      blocks.push({
        type: 'table',
        table: { style: 'normal', caption: '', headers, rows, aligns },
        tableNum: tableCount,
      });
      continue;
    }

    // Image with caption ABOVE (`:::figure-top\n![cap](src)\n:::`)
    if (trimmed === ':::figure-top') {
      flushPara();
      const inner: string[] = [];
      i++;
      while (i < bodyLines.length && bodyLines[i].trim() !== ':::') {
        if (bodyLines[i].trim()) inner.push(bodyLines[i].trim());
        i++;
      }
      i++; // skip closing :::
      const imgM = (inner[0] || '').match(/^!\[(.*)\]\(([^)]+)\)$/);
      if (imgM) {
        figureCount++;
        blocks.push({
          type: 'image',
          caption: imgM[1].trim(),
          src: imgM[2].trim(),
          figureNum: figureCount,
          captionPosition: 'top',
        });
      }
      continue;
    }

    // Image with optional caption: `![توضیح تصویر](hiss-img:img_xxx)` or `https://...`
    const imgMatch = trimmed.match(/^!\[(.*)\]\(([^)]+)\)$/);
    if (imgMatch) {
      flushPara();
      figureCount++;
      blocks.push({
        type: 'image',
        caption: imgMatch[1].trim(),
        src: imgMatch[2].trim(),
        figureNum: figureCount,
      });
      i++;
      continue;
    }

    // Horizontal rule
    if (/^---+$|^\*\*\*+$/.test(trimmed)) {
      flushPara();
      blocks.push({ type: 'hr' });
      i++;
      continue;
    }

    // Heading
    const heading = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (heading) {
      flushPara();
      blocks.push({
        type: 'heading',
        level: heading[1].length as 1 | 2 | 3,
        text: heading[2],
      });
      i++;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('> ')) {
      flushPara();
      blocks.push({ type: 'blockquote', text: trimmed.slice(2) });
      i++;
      continue;
    }

    // Unordered or Ordered list (supports up to 3 nested indent levels!)
    const listMatch = line.match(/^([ \t]*)(?:([-•*])|([0-9۰-۹]+)\.)\s+(.+)$/);
    if (listMatch) {
      flushPara();
      const firstOrdered = Boolean(listMatch[3]);
      const nestedItems: NestedListItem[] = [];
      while (i < bodyLines.length) {
        const lm = bodyLines[i].match(/^([ \t]*)(?:([-•*])|([0-9۰-۹]+)\.)\s+(.+)$/);
        if (!lm) break;
        const rawIndent = lm[1].replace(/\t/g, '  ').length;
        const level = Math.min(2, Math.floor(rawIndent / 2)) as 0 | 1 | 2;
        nestedItems.push({
          text: lm[4].trim(),
          level,
          ordered: Boolean(lm[3]),
        });
        i++;
      }
      blocks.push({
        type: 'list',
        ordered: firstOrdered,
        items: nestedItems.map((n) => n.text),
        nestedItems,
      });
      continue;
    }

    paraBuf.push(line);
    i++;
  }

  flushPara();
  return { blocks, footnotes, references };
}

function replaceSafeLinks(html: string): string {
  const parts: string[] = [];
  let i = 0;
  let plainStart = 0;
  let noCloseBracket = false;
  let noCloseParen = false;
  while (i < html.length) {
    const open = html.indexOf('[', i);
    if (open < 0 || noCloseBracket || noCloseParen) break;
    const mid = html.indexOf('](', open + 1);
    if (mid < 0) {
      noCloseBracket = true;
      break;
    }
    if (mid === open + 1 || html.slice(open + 1, mid).includes(']')) {
      i = open + 1;
      continue;
    }
    const urlStart = mid + 2;
    const isHttp = html.startsWith('http://', urlStart) || html.startsWith('https://', urlStart);
    if (!isHttp) {
      i = open + 1;
      continue;
    }
    const close = html.indexOf(')', urlStart);
    if (close < 0) {
      noCloseParen = true;
      break;
    }
    const url = html.slice(urlStart, close);
    if (/\s/.test(url) || url.length < 10) {
      i = open + 1;
      continue;
    }
    const label = html.slice(open + 1, mid);
    parts.push(
      html.slice(plainStart, open),
      `<a href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>`,
    );
    i = close + 1;
    plainStart = i;
  }
  if (plainStart === 0) return html;
  parts.push(html.slice(plainStart));
  return parts.join('');
}

function renderInlineSegment(
  escaped: string,
  fnMap: Map<string, FootnoteItem>,
  refNums: Set<string>,
): string {
  // Mask inline code spans FIRST so links/bold/italic/markers inside `code` remain literal.
  const codeTokens: string[] = [];
  let out = escaped.replace(/`([^`\n]+)`/g, (_, code: string) => {
    const idx = codeTokens.push(`<code>${code}</code>`) - 1;
    return `\uE010${idx}\uE011`;
  });
  // Bold & italic
  out = out.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/\*([^*\n]+)\*/g, '<em>$1</em>');
  // Footnote references: ALWAYS PERSIAN digit superscript inside body text!
  out = out.replace(/\[\^([^\]]+)\]/g, (_, key) => {
    const fn = fnMap.get(key.trim());
    const fa = fn ? fn.faNumber : toPersianDigits(key);
    const id = fn ? fn.enNumber : String(key).replace(/[^\w-]/g, '') || '0';
    return `<sup class="hiss-fn-ref"><a href="#hiss-fn-${id}" id="hiss-ref-${id}">${fa}</a></sup>`;
  });
  // Academic reference brackets `[1]` ONLY when matching an actual defined reference!
  if (refNums.size > 0) {
    out = out.replace(/\[(\d+)\]/g, (m, num) => {
      if (!refNums.has(num)) return m;
      return `<span class="hiss-cite-ref"><a href="#hiss-ref-item-${num}">[${toPersianDigits(num)}]</a></span>`;
    });
  }
  // Safe links (strictly O(N) non-backtracking parser; input is already HTML-escaped)
  out = replaceSafeLinks(out);
  if (codeTokens.length > 0) {
    out = out.replace(/\uE010(\d+)\uE011/g, (_, idx: string) => codeTokens[Number(idx)] ?? '');
  }
  return out;
}

function renderInlineHtml(
  raw: string,
  fnMap: Map<string, FootnoteItem>,
  refNums: Set<string> = new Set(),
): string {
  // Extremely long unformatted RTL runs are expensive to lay out as one line box.
  // Keep the original textContent and leave Markdown tokens intact.
  if (raw.length > 12000 && !/[\[*\x60{]/.test(raw)) {
    const pieces: string[] = [];
    let offset = 0;
    while (offset < raw.length) {
      const space = raw.length - offset > 3000 ? raw.indexOf(' ', offset + 2400) : -1;
      const end = space < 0 ? raw.length : space + 1;
      pieces.push('<span class="long-run">' + escapeHtml(raw.slice(offset, end)) + '</span>');
      offset = end;
    }
    return pieces.join('');
  }
  // Strip private sentinel chars if user pasted raw \uE010/\uE011 before inserting code placeholders.
  const sanitized = raw.replace(/[\uE010\uE011]/g, '');
  // Split inline font spans in strict O(N) (allowlist-checked inside splitFontSpans — zero XSS risk!)
  return splitFontSpans(sanitized)
    .map((seg) => {
      if (seg.kind === 'font') {
        const css = getFontOption(seg.fontId).cssFamily.replace(/"/g, '&quot;');
        return `<span class="hiss-font-span" style="font-family:${css}">${renderInlineSegment(escapeHtml(seg.text), fnMap, refNums)}</span>`;
      }
      return renderInlineSegment(escapeHtml(seg.text), fnMap, refNums);
    })
    .join('');
}

export function renderMarkdownToHtml(
  source: string,
  imagesMap: Record<string, StoredImage> = {},
  options: { numberedSections?: boolean } = {},
): string {
  const { blocks, footnotes, references } = parseDocumentBlocks(source);
  const fnMap = new Map<string, FootnoteItem>(footnotes.map((f) => [f.key, f]));
  const refNums = new Set<string>(references.map((r) => r.num));
  const parts: string[] = [];
  let sec1 = 0;
  let sec2 = 0;
  let sec3 = 0;

  for (const b of blocks) {
    switch (b.type) {
      case 'heading': {
        let prefix = '';
        if (options.numberedSections) {
          if (b.level === 1) {
            sec1++;
            sec2 = 0;
            sec3 = 0;
            prefix = `<span dir="ltr" style="color:var(--accent);margin-left:0.45rem;font-weight:700">${toPersianDigits(sec1)}</span>`;
          } else if (b.level === 2) {
            if (sec1 === 0) sec1 = 1;
            sec2++;
            sec3 = 0;
            prefix = `<span dir="ltr" style="color:var(--accent);margin-left:0.45rem;font-weight:700">${toPersianDigits(sec1)}.${toPersianDigits(sec2)}</span>`;
          } else {
            if (sec1 === 0) sec1 = 1;
            if (sec2 === 0) sec2 = 1;
            sec3++;
            prefix = `<span dir="ltr" style="color:var(--accent);margin-left:0.45rem;font-weight:600">${toPersianDigits(sec1)}.${toPersianDigits(sec2)}.${toPersianDigits(sec3)}</span>`;
          }
        }
        parts.push(`<h${b.level}>${prefix}${renderInlineHtml(b.text, fnMap, refNums)}</h${b.level}>`);
        break;
      }
      case 'paragraph':
        parts.push(`<p>${b.lines.map((ln) => renderInlineHtml(ln, fnMap, refNums)).join('<br />')}</p>`);
        break;
      case 'blockquote':
        parts.push(`<blockquote>${renderInlineHtml(b.text, fnMap, refNums)}</blockquote>`);
        break;
      case 'hr':
        parts.push('<hr />');
        break;
      case 'list': {
        const listItems = b.nestedItems || b.items.map((t) => ({ text: t, level: 0 as const, ordered: b.ordered }));
        // Build proper nested <ul>/<ol> HTML up to 3 levels deep
        let out = '';
        const stack: Array<'ul' | 'ol'> = [];
        for (const it of listItems) {
          const desiredDepth = it.level + 1;
          const desiredTag: 'ul' | 'ol' = it.ordered ? 'ol' : 'ul';
          while (stack.length > desiredDepth) {
            out += `</${stack.pop()}>`;
          }
          while (stack.length < desiredDepth) {
            out += `<${desiredTag}>`;
            stack.push(desiredTag);
          }
          out += `<li>${renderInlineHtml(it.text, fnMap, refNums)}</li>`;
        }
        while (stack.length > 0) {
          out += `</${stack.pop()}>`;
        }
        parts.push(out);
        break;
      }
      case 'image': {
        let resolvedSrc = b.src;
        if (b.src.startsWith('hiss-img:')) {
          const id = b.src.slice('hiss-img:'.length);
          resolvedSrc = imagesMap[id]?.dataUrl || '';
        }
        const safeSrc = /^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/]+=*$/.test(resolvedSrc) ? resolvedSrc : '';
        if (safeSrc) {
          const capHtml = b.caption
            ? `<figcaption style="margin:${b.captionPosition === 'top' ? '0 0 0.65rem' : '0.65rem 0 0'}"><strong>شکل ${toPersianDigits(b.figureNum)}:</strong> ${renderInlineHtml(b.caption, fnMap, refNums)}</figcaption>`
            : '';
          const imgHtml = `<img src="${escapeHtml(safeSrc)}" alt="${escapeHtml(b.caption)}" />`;
          parts.push(
            `<figure class="hiss-figure">${b.captionPosition === 'top' ? capHtml + imgHtml : imgHtml + capHtml}</figure>`,
          );
        } else {
          parts.push(
            `<figure class="hiss-figure"><figcaption><em>[تصویر پیدا نشد: ${escapeHtml(b.caption || b.src)}]</em></figcaption></figure>`,
          );
        }
        break;
      }
      case 'table': {
        const { table, tableNum } = b;
        const cls = `hiss-table-${table.style || 'latex'}`;
        const capHtml = table.caption
          ? `<figcaption style="margin:${table.captionPosition === 'bottom' ? '0.65rem 0 0' : '0 0 0.65rem'}"><strong>جدول ${toPersianDigits(tableNum)}:</strong> ${renderInlineHtml(table.caption, fnMap, refNums)}</figcaption>`
          : '';
        const alignAt = (idx: number) => {
          const a = table.aligns[idx];
          return a === 'left' || a === 'center' || a === 'right' ? a : 'right';
        };
        const renderCellBadge = (raw: string) => {
          const t = raw.trim();
          if (t === '✓') {
            return '<span style="display:inline-flex;align-items:center;justify-content:center;width:1.45rem;height:1.45rem;border-radius:999px;background:rgba(47,102,83,0.14);color:#2F6653;font-weight:700;font-size:0.8rem">✓</span>';
          }
          if (t === '✗') {
            return '<span style="display:inline-flex;align-items:center;justify-content:center;width:1.45rem;height:1.45rem;border-radius:999px;background:rgba(184,64,50,0.12);color:#B84032;font-weight:700;font-size:0.8rem">✗</span>';
          }
          return renderInlineHtml(raw, fnMap, refNums);
        };
        const thead = `<thead><tr>${table.headers
          .map((h, idx) => `<th style="text-align:${alignAt(idx)}">${renderInlineHtml(h, fnMap, refNums)}</th>`)
          .join('')}</tr></thead>`;
        const tbody = `<tbody>${table.rows
          .map(
            (r) =>
              `<tr>${table.headers
                .map((_, idx) => `<td style="text-align:${alignAt(idx)}">${renderCellBadge(r[idx] || '')}</td>`)
                .join('')}</tr>`,
          )
          .join('')}</tbody>`;
        const sumCells = (table as ParsedTable & { _computedSummary?: string[] })._computedSummary;
        const tfoot =
          sumCells && sumCells.some(Boolean)
            ? `<tfoot><tr>${table.headers
                .map((_, idx) => `<td style="text-align:${alignAt(idx)}">${escapeHtml(sumCells[idx] || '')}</td>`)
                .join('')}</tr></tfoot>`
            : '';
        const inner =
          table.captionPosition === 'bottom'
            ? `<table class="${cls}">${thead}${tbody}${tfoot}</table>${capHtml}`
            : `${capHtml}<table class="${cls}">${thead}${tbody}${tfoot}</table>`;
        parts.push(`<figure class="hiss-table-wrap">${inner}</figure>`);
        break;
      }
    }
  }

  // Footnotes section — STRICTLY LEFT-ALIGNED English numbers: 1. X / 2. x / 3. ...
  if (footnotes.length > 0) {
    parts.push(
      `<section class="hiss-footnotes" dir="ltr">
        <div class="hiss-fn-title">Footnotes</div>
        ${footnotes
          .map(
            (f) =>
              `<div class="hiss-fn-item" id="hiss-fn-${f.enNumber}" dir="ltr">
                <span class="hiss-fn-num">${f.enNumber}.</span>
                <span dir="auto" style="flex:1">${renderInlineHtml(f.text, fnMap, refNums)}</span>
              </div>`,
          )
          .join('')}
      </section>`,
    );
  }

  // Academic References section (only when references exist)
  if (references.length > 0) {
    parts.push(
      `<section class="hiss-refs" dir="rtl">
        <div class="hiss-refs-title">منابع و مراجع</div>
        ${references
          .map(
            (r) =>
              `<div id="hiss-ref-item-${r.num}" style="display:flex;align-items:baseline;gap:0.55rem;margin-bottom:0.45rem;font-size:0.88rem;line-height:1.85">
                <span style="font-weight:700;color:var(--accent);flex-shrink:0">[${r.faNum}]</span>
                <span dir="auto" style="flex:1">${escapeHtml(r.text)}</span>
              </div>`,
          )
          .join('')}
      </section>`,
    );
  }

  return parts.join('\n');
}

export function stripMarkdownForCopy(source: string): string {
  const { blocks, footnotes, references } = parseDocumentBlocks(source);
  const fnMap = new Map<string, FootnoteItem>(footnotes.map((f) => [f.key, f]));
  const toSuper = (n: string) =>
    n.replace(/[0-9]/g, (d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(d)]);
  const clean = (s: string) =>
    stripFontMarkers(s)
      .replace(/\[\^([^\]]+)\]/g, (_, key: string) => {
        const fn = fnMap.get(key.trim());
        return fn ? toSuper(fn.enNumber) : '';
      })
      .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '$1 ($2)')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/\*\*([^*\n]+)\*\*/g, '$1')
      .replace(/\*([^*\n]+)\*/g, '$1');
  const out: string[] = [];
  for (const b of blocks) {
    if (b.type === 'heading' || b.type === 'blockquote') out.push(clean(b.text));
    else if (b.type === 'paragraph') out.push(clean(b.lines.join('\n')));
    else if (b.type === 'list') {
      const items = b.nestedItems || b.items.map((t) => ({ text: t, level: 0 as const, ordered: b.ordered }));
      const counters = [0, 0, 0];
      out.push(
        items
          .map((it) => {
            for (let k = it.level + 1; k < 3; k++) counters[k] = 0;
            counters[it.level]++;
            const pad = '  '.repeat(it.level);
            const marker = it.ordered ? `${counters[it.level]}. ` : it.level === 0 ? '• ' : it.level === 1 ? '◦ ' : '▪ ';
            return `${pad}${marker}${clean(it.text)}`;
          })
          .join('\n'),
      );
    } else if (b.type === 'hr') out.push('────────');
    else if (b.type === 'image' && b.caption) out.push(`[شکل ${toPersianDigits(b.figureNum)}: ${clean(b.caption)}]`);
    else if (b.type === 'table') {
      const cap = b.table.caption ? `جدول ${toPersianDigits(b.tableNum)}: ${clean(b.table.caption)}\n` : '';
      const summary = (b.table as ParsedTable & {_computedSummary?: string[]})._computedSummary;
      const rows = [b.table.headers, ...b.table.rows, ...(summary ? [summary] : [])];
      out.push(cap + rows.map((row) => row.map(clean).join(' | ')).join('\n'));
    }
  }
  if (references.length > 0) {
    out.push('منابع\n' + references.map((r) => '[' + r.num + '] ' + clean(r.text)).join('\n'));
  }
  if (footnotes.length > 0) {
    out.push('────────\n' + footnotes.map((f) => `${f.enNumber}. ${clean(f.text)}`).join('\n'));
  }
  return out.join('\n\n').trim();
}

export function getNextFootnoteNumber(source: string): number {
  const nums = Array.from(source.matchAll(/\[\^(\d+)\]/g)).map((m) => Number(m[1]));
  if (nums.length === 0) return 1;
  return Math.max(...nums) + 1;
}
