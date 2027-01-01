import {ReferenceImport} from './ReferenceImport';
import React, { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import type { SpellIssue } from '../lib/spellcheck';
import {
  Plus,
  Trash2,
  ArrowLeftRight,
  GripVertical,
  ChevronUp,
  ChevronDown,
  AlertTriangle,
  ArrowUpDown,
  Calculator,
  Check,
} from 'lucide-react';
import type {
  DocMode,
  DocNode,
  FocusScope,
  FontFamilyId,
  FontScale,
  FootnoteEntry,
  ParsedTable,
  ReferenceEntry,
  RefWarning,
  StoredImage,
  TableMathOp,
  TableStyle,
} from '../types';
import { getFontOption, isFontFamilyId, splitFontSpans } from '../lib/fonts';
import { scanTableFigureMentions } from '../lib/autoRefCheck';
import { computeColumnMath, MATH_OP_LABELS } from '../lib/tableMath';
import { computeSectionNumberMap, getOrderedFootnotes, getReferenceNumMap, makeNodeId } from '../lib/docModel';
import { toPersianDigits } from '../lib/persianPolish';

export interface RichBlockEditorHandle {
  captureSelection: () => void;
  insertFootnoteRefAtSavedCaret: (fnId: string) => void;
  insertReferenceCiteAtSavedCaret: (refId: string) => void;
  insertNodeAfterActive: (node: DocNode) => void;
  focusFirstBlock: () => void;
  focusNodeById: (nodeId: string) => void;
  centerActiveCaretNow: () => void;
  execFormat: (cmd: 'bold' | 'italic' | 'ul' | 'ol' | 'indent' | 'outdent') => void;
  execFont: (fontId: FontFamilyId | null) => boolean;
  getSelectionFont: () => FontFamilyId | null;
  insertOrConvertSection: (level: 1 | 2 | 3 | 'paragraph') => void;
}

interface RichBlockEditorProps {
  docMode: DocMode;
  nodes: DocNode[];
  footnotes: FootnoteEntry[];
  references: ReferenceEntry[];
  imagesMap: Record<string, StoredImage>;
  focusScope: FocusScope;
  typewriterMode: boolean;
  fontScale: FontScale;
  polishHighlights?: { nonce: number; byNodeId: Record<string, Array<[number, number]>> } | null;
  spellIssues?: SpellIssue[];
  onChange: (nodes: DocNode[], footnotes: FootnoteEntry[], references: ReferenceEntry[]) => void;
  onStructuralDelete?: (
    label: string,
    nextNodes: DocNode[],
    nextFootnotes: FootnoteEntry[],
    nextRefs: ReferenceEntry[],
  ) => void;
  onRequestAddReference: () => void;
  onPasteImage: (file: File) => void;
  onPasteLatexTable: (raw: string) => void;
  onTypingActivity?: () => void;
}

const FONT_CLASS: Record<FontScale, string> = {
  sm: 'text-[16px] leading-[34px]',
  md: 'text-[18.5px] leading-[40px]',
  lg: 'text-[21px] leading-[46px]',
  xl: 'text-[24px] leading-[52px]',
};

/**
 * Safely serialize contentEditable element back into clean Markdown + inline `[^fn_id]` & `[@ref_id]`.
 * Preserves **bold**, *italic*, and 3-level nested bullet (`-`, `  -`, `    -`) & numbered lists!
 */
function serializeEditable(el: HTMLElement, listDepth = 0): string {
  let out = '';
  el.childNodes.forEach((child) => {
    if (child.nodeType === Node.TEXT_NODE) {
      out += child.textContent || '';
    } else if (child.nodeType === Node.ELEMENT_NODE) {
      const elem = child as HTMLElement;
      const tag = elem.tagName;
      const fnId = elem.dataset?.fnId;
      const refId = elem.dataset?.refId;
      if (fnId) {
        out += `[^${fnId}]`;
      } else if (refId) {
        out += `[@${refId}]`;
      } else if (elem.dataset?.fontId && isFontFamilyId(elem.dataset.fontId)) {
        const inner = serializeEditable(elem, listDepth);
        out += inner ? `{{font:${elem.dataset.fontId}}}${inner}{{/font}}` : '';
      } else if (tag === 'DIV' || tag === 'P') {
        // Browsers may represent a pasted line as a block instead of a BR.
        if (out && !out.endsWith('\n')) out += '\n';
        const emptyLine = elem.childNodes.length === 1 && elem.firstChild?.nodeName === 'BR';
        if (!emptyLine) out += serializeEditable(elem, listDepth);
        if (elem.nextSibling && (emptyLine || !out.endsWith('\n'))) out += '\n';
      } else if (tag === 'BR') {
        out += '\n';
      } else if (tag === 'STRONG' || tag === 'B') {
        const inner = serializeEditable(elem, listDepth);
        out += inner ? `**${inner}**` : '';
      } else if (tag === 'EM' || tag === 'I') {
        const inner = serializeEditable(elem, listDepth);
        out += inner ? `*${inner}*` : '';
      } else if (tag === 'UL' || tag === 'OL') {
        const isOrdered = tag === 'OL';
        const indent = '  '.repeat(Math.min(2, listDepth));
        let num = 1;
        const lines: string[] = [];
        elem.childNodes.forEach((li) => {
          if (li.nodeType === Node.ELEMENT_NODE && (li as HTMLElement).tagName === 'LI') {
            const liEl = li as HTMLElement;
            let itemText = '';
            const nestedParts: string[] = [];
            liEl.childNodes.forEach((sub) => {
              if (
                sub.nodeType === Node.ELEMENT_NODE &&
                ((sub as HTMLElement).tagName === 'UL' || (sub as HTMLElement).tagName === 'OL')
              ) {
                nestedParts.push(serializeEditable(sub as HTMLElement, listDepth + 1));
              } else {
                const tmp = document.createElement('div');
                tmp.appendChild(sub.cloneNode(true));
                itemText += serializeEditable(tmp, listDepth);
              }
            });
            const marker = isOrdered ? `${num++}. ` : '- ';
            lines.push(`${indent}${marker}${itemText.replace(/\n+$/, '')}`);
            nestedParts.forEach((np) => {
              if (np) lines.push(np);
            });
          } else if (
            li.nodeType === Node.ELEMENT_NODE &&
            ((li as HTMLElement).tagName === 'UL' || (li as HTMLElement).tagName === 'OL')
          ) {
            lines.push(serializeEditable(li as HTMLElement, listDepth + 1));
          }
        });
        if (out && !out.endsWith('\n')) out += '\n';
        out += lines.join('\n');
      } else {
        out += serializeEditable(elem, listDepth);
      }
    }
  });
  return out;
}

function createFootnoteSupEl(
  fnId: string,
  num: number | undefined,
  onClick: (id: string) => void,
): HTMLElement {
  const sup = document.createElement('sup');
  sup.contentEditable = 'false';
  sup.dataset.fnId = fnId;
  sup.className = 'hiss-fn-inline';
  sup.textContent = num ? toPersianDigits(num) : '۱';
  sup.title = num ? `پاورقی ${num}` : 'پاورقی';
  sup.addEventListener('click', (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    onClick(fnId);
  });
  return sup;
}

function createCiteSpanEl(
  refId: string,
  num: number | undefined,
  onClick: (id: string) => void,
): HTMLElement {
  const span = document.createElement('span');
  span.contentEditable = 'false';
  span.dataset.refId = refId;
  span.className = 'hiss-cite-inline';
  span.textContent = `[${num ? toPersianDigits(num) : '؟'}]`;
  span.title = num ? `منبع ${toPersianDigits(num)}` : 'منبع';
  span.addEventListener('click', (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    onClick(refId);
  });
  return span;
}

function appendInlineMarkdown(
  parent: HTMLElement,
  raw: string,
  fnNumById: Map<string, number>,
  refNumById: Map<string, number>,
  onClickFootnote: (fnId: string) => void,
  onClickRef: (refId: string) => void,
) {
  for (const seg of splitFontSpans(raw)) {
    if (seg.kind === 'font') {
      const span = document.createElement('span');
      span.dataset.fontId = seg.fontId;
      span.style.fontFamily = getFontOption(seg.fontId).cssFamily;
      appendInlineMarkdown(span, seg.text, fnNumById, refNumById, onClickFootnote, onClickRef);
      parent.appendChild(span);
      continue;
    }
    const parts = seg.text.split(/(\*\*[^*]+\*\*|\*[^*]+\*|\[\^[^\]]+\]|\[@[^\]]+\])/g);
    for (const part of parts) {
      if (!part) continue;
      const fnMatch = part.match(/^\[\^([^\]]+)\]$/);
      if (fnMatch) {
        const fnId = fnMatch[1].trim();
        parent.appendChild(createFootnoteSupEl(fnId, fnNumById.get(fnId), onClickFootnote));
        continue;
      }
      const refMatch = part.match(/^\[@([^\]]+)\]$/);
      if (refMatch) {
        const refId = refMatch[1].trim();
        parent.appendChild(createCiteSpanEl(refId, refNumById.get(refId), onClickRef));
        continue;
      }
      if (part.startsWith('**') && part.endsWith('**')) {
        const s = document.createElement('strong');
        appendInlineMarkdown(s, part.slice(2, -2), fnNumById, refNumById, onClickFootnote, onClickRef);
        parent.appendChild(s);
        continue;
      }
      if (part.startsWith('*') && part.endsWith('*')) {
        const em = document.createElement('em');
        appendInlineMarkdown(em, part.slice(1, -1), fnNumById, refNumById, onClickFootnote, onClickRef);
        parent.appendChild(em);
        continue;
      }
      // Bound the browser's RTL line layout cost on extremely long pasted paragraphs.
      // These spans serialize as plain text, without adding hard line breaks.
      if (part.length > 12000) {
        let offset = 0;
        while (offset < part.length) {
          const next = part.length - offset > 3000 ? part.indexOf(' ', offset + 2400) : -1;
          const end = next < 0 ? part.length : next + 1;
          const chunk = document.createElement('span');
          chunk.style.display = 'block';
          chunk.textContent = part.slice(offset, end);
          parent.appendChild(chunk);
          offset = end;
        }
      } else parent.appendChild(document.createTextNode(part));
    }
  }
}

/**
 * Build DOM for a contentEditable paragraph supporting:
 * - `**bold**`, `*italic*`
 * - 3-level nested bullet (`<ul>`) and numbered (`<ol>`) lists
 * - real Persian superscript footnotes (`۱`, `۲`, ...)
 * - real bracketed Persian citation chips (`[۱]`, `[۲]`, ...)
 */
function renderEditableDom(
  el: HTMLElement,
  raw: string,
  fnNumById: Map<string, number>,
  refNumById: Map<string, number>,
  onClickFootnote: (fnId: string) => void,
  onClickRef: (refId: string) => void,
) {
  el.innerHTML = '';
  const lines = raw.split('\n');
  const listStack: HTMLElement[] = [];

  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i];
    const lm = ln.match(/^([ \t]*)(?:([-•*])|([0-9۰-۹]+)\.)\s+(.*)$/);
    if (lm) {
      const rawIndent = lm[1].replace(/\t/g, '  ').length;
      const depth = Math.min(2, Math.floor(rawIndent / 2));
      const tag = lm[3] ? 'OL' : 'UL';

      while (listStack.length > depth + 1) listStack.pop();
      while (listStack.length <= depth) {
        const listEl = document.createElement(tag.toLowerCase());
        if (listStack.length === 0) {
          el.appendChild(listEl);
        } else {
          const parentList = listStack[listStack.length - 1];
          const lastLi = parentList.lastElementChild || parentList;
          lastLi.appendChild(listEl);
        }
        listStack.push(listEl);
      }

      const li = document.createElement('li');
      appendInlineMarkdown(li, lm[4], fnNumById, refNumById, onClickFootnote, onClickRef);
      listStack[depth].appendChild(li);
    } else {
      listStack.length = 0;
      if (i > 0 && el.lastChild && el.lastChild.nodeName !== 'UL' && el.lastChild.nodeName !== 'OL') {
        el.appendChild(document.createElement('br'));
      }
      if (ln) {
        appendInlineMarkdown(el, ln, fnNumById, refNumById, onClickFootnote, onClickRef);
      }
    }
  }
}

function clearPolishMarks(el: HTMLElement): void {
  const marks = el.querySelectorAll('mark.hiss-polish-mark');
  if (!marks.length) return;
  marks.forEach((m) => {
    const parent = m.parentNode;
    if (!parent) return;
    while (m.firstChild) parent.insertBefore(m.firstChild, m);
    parent.removeChild(m);
  });
  el.normalize();
}

function applyPolishMarks(el: HTMLElement, spans: Array<[number, number]>): void {
  clearPolishMarks(el);
  if (!spans.length) return;
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const textNodes: Array<{ node: Text; start: number; end: number }> = [];
  let pos = 0;
  for (let tn = walker.nextNode(); tn; tn = walker.nextNode()) {
    const t = tn as Text;
    const len = t.textContent?.length ?? 0;
    textNodes.push({ node: t, start: pos, end: pos + len });
    pos += len;
  }
  const cuts: Array<{ node: Text; from: number; to: number }> = [];
  for (const [s, e] of spans) {
    for (const entry of textNodes) {
      if (entry.end <= s || entry.start >= e) continue;
      const from = Math.max(0, s - entry.start);
      const to = Math.min(entry.end, e) - entry.start;
      if (to > from) cuts.push({ node: entry.node, from, to });
    }
  }
  // Already sorted descending by `from` — walk forward so earlier DOM offsets never shift!
  cuts.sort((a, b) => (a.node === b.node ? b.from - a.from : 0));
  for (const { node, from, to } of cuts) {
    if (!node.isConnected) continue;
    const len = node.textContent?.length ?? 0;
    if (from < 0 || to > len || to <= from) continue;
    const range = document.createRange();
    range.setStart(node, from);
    range.setEnd(node, to);
    const mark = document.createElement('mark');
    mark.className = 'hiss-polish-mark';
    try {
      range.surroundContents(mark);
    } catch {
      const frag = range.extractContents();
      mark.appendChild(frag);
      range.insertNode(mark);
    }
  }
}

/* ============================================================================
   Single Editable Text Block (Paragraph / Heading / Blockquote)
   ============================================================================ */
interface TextBlockProps {
  node: Extract<DocNode, { type: 'paragraph' | 'heading' | 'blockquote' }>;
  fnNumById: Map<string, number>;
  refNumById: Map<string, number>;
  badgeSig: string;
  isDimmed: boolean;
  fontClass: string;
  isFirst: boolean;
  onRegisterRef: (id: string, el: HTMLDivElement | null) => void;
  onFocusId: (id: string) => void;
  onUpdateTextId: (id: string, nextText: string) => void;
  onConvertId: (id: string, nextNode: DocNode) => void;
  onEnterId: (id: string) => void;
  onBackspaceId: (id: string) => void;
  onClickFootnote: (fnId: string) => void;
  onClickRef: (refId: string) => void;
  onPasteImage: (file: File) => void;
  onPasteLatexTable: (raw: string) => void;
  onTypingActivity?: () => void;
}

const TextBlock: React.FC<TextBlockProps> = React.memo(({
  node,
  fnNumById,
  refNumById,
  badgeSig,
  isDimmed,
  fontClass,
  isFirst,
  onRegisterRef,
  onFocusId,
  onUpdateTextId,
  onConvertId,
  onEnterId,
  onBackspaceId,
  onClickFootnote,
  onClickRef,
  onPasteImage,
  onPasteLatexTable,
  onTypingActivity,
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const lastTextSig = useRef<string>('');
  const lastBadgeSig = useRef<string>('');

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    onRegisterRef(node.id, el);
    return () => onRegisterRef(node.id, null);
  }, [node.id, onRegisterRef]);

  // Sync text content ONLY on real external changes (Polish / initial mount / undo)
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (lastTextSig.current===node.text && el.hasChildNodes())return
    const current = serializeEditable(el);
    if (!el.hasChildNodes() || current !== node.text) {
      renderEditableDom(el, node.text, fnNumById, refNumById, onClickFootnote, onClickRef);
      lastTextSig.current = node.text;
      lastBadgeSig.current = badgeSig;
    }
  }, [node.text, fnNumById, refNumById, badgeSig, onClickFootnote, onClickRef]);

  // Live in-place renumbering of `[۹]` ↔ `[۱۰]` and `۱` ↔ `۲` chips WITHOUT resetting cursor or DOM!
  useEffect(() => {
    const el = ref.current;
    if (!el || lastBadgeSig.current === badgeSig) return;
    el.querySelectorAll('sup[data-fn-id]').forEach((sup) => {
      const id = (sup as HTMLElement).dataset.fnId || '';
      const n = fnNumById.get(id);
      if (n) {
        sup.textContent = toPersianDigits(n);
        (sup as HTMLElement).title = `پاورقی ${n}`;
      }
    });
    el.querySelectorAll('span[data-ref-id]').forEach((span) => {
      const id = (span as HTMLElement).dataset.refId || '';
      const n = refNumById.get(id);
      if (n) {
        span.textContent = `[${toPersianDigits(n)}]`;
        (span as HTMLElement).title = `منبع ${toPersianDigits(n)}`;
      }
    });
    lastBadgeSig.current = badgeSig;
  }, [badgeSig, fnNumById, refNumById]);

  const handleInput = () => {
    const el = ref.current;
    if (!el) return;
    clearPolishMarks(el);
    const next = serializeEditable(el);

    if (node.type === 'paragraph') {
      if (next.startsWith('# ')) {
        onConvertId(node.id, { id: node.id, type: 'heading', level: 1, text: next.slice(2) });
        return;
      }
      if (next.startsWith('## ')) {
        onConvertId(node.id, { id: node.id, type: 'heading', level: 2, text: next.slice(3) });
        return;
      }
      if (next.startsWith('### ')) {
        onConvertId(node.id, { id: node.id, type: 'heading', level: 3, text: next.slice(4) });
        return;
      }
      if (next.startsWith('> ')) {
        onConvertId(node.id, { id: node.id, type: 'blockquote', text: next.slice(2) });
        return;
      }
    }

    lastTextSig.current = next;
    onUpdateTextId(node.id, next);
    onTypingActivity?.();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    // Allow Tab / Shift+Tab to nest/unnest list items up to 3 levels!
    const sel = window.getSelection();
    const inList =
      sel &&
      sel.anchorNode &&
      Boolean(
        (sel.anchorNode.nodeType === Node.ELEMENT_NODE
          ? (sel.anchorNode as HTMLElement)
          : sel.anchorNode.parentElement
        )?.closest('li'),
      );

    if (inList && e.key === 'Tab') {
      e.preventDefault();
      if (e.shiftKey) {
        document.execCommand('outdent');
      } else {
        // Limit max nesting depth to 3 levels
        const li = (
          sel!.anchorNode!.nodeType === Node.ELEMENT_NODE
            ? (sel!.anchorNode as HTMLElement)
            : sel!.anchorNode!.parentElement
        )?.closest('li');
        let depth = 0;
        let p = li?.parentElement;
        while (p && p !== ref.current) {
          if (p.tagName === 'UL' || p.tagName === 'OL') depth++;
          p = p.parentElement;
        }
        if (depth < 3) document.execCommand('indent');
      }
      handleInput();
      return;
    }

    if (e.key === 'Enter' && !e.shiftKey) {
      // Inside a list item: let browser cleanly create next bullet/number item!
      if (inList) {
        window.setTimeout(handleInput, 0);
        return;
      }
      e.preventDefault();
      onEnterId(node.id);
    } else if (e.key === 'Backspace') {
      const el = ref.current;
      if (!el) return;
      if (serializeEditable(el) === '') {
        e.preventDefault();
        if (node.type !== 'paragraph') {
          onConvertId(node.id, { id: node.id, type: 'paragraph', text: '' });
        } else {
          onBackspaceId(node.id);
        }
      }
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    const items = e.clipboardData?.items;
    if (items) {
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const f = item.getAsFile();
          if (f) {
            e.preventDefault();
            onPasteImage(f);
            return;
          }
        }
      }
    }
    const plain = e.clipboardData?.getData('text/plain') || '';
    if (/\\begin\{(table|tabular)\}/.test(plain)) {
      e.preventDefault();
      onPasteLatexTable(plain);
      return;
    }
    e.preventDefault();
    if (!plain) return;
    const editor = ref.current;
    const sel = window.getSelection();
    if (!editor || !sel?.rangeCount || !editor.contains(sel.getRangeAt(0).commonAncestorContainer)) return;
    const before = editor.innerHTML;
    try {
      if (document.execCommand?.('insertText', false, plain)) return;
    } catch {
      // Some browsers disable the legacy editing command.
    }
    if (editor.innerHTML === before) {
      if (!sel.rangeCount) return;
      const range = sel.getRangeAt(0);
      if (!editor.contains(range.commonAncestorContainer)) return;
      range.deleteContents();
      const textNode = document.createTextNode(plain);
      range.insertNode(textNode);
      range.setStartAfter(textNode);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
    }
    editor.dispatchEvent(new Event('input', { bubbles: true }));
  };

  const typeStyle =
    node.type === 'heading'
      ? node.level === 1
        ? 'text-2xl sm:text-3xl font-bold leading-[1.5] mt-6 mb-2.5'
        : node.level === 2
        ? 'text-xl sm:text-2xl font-bold leading-[1.55] mt-5 mb-2'
        : 'text-lg sm:text-xl font-semibold leading-[1.6] mt-4 mb-1.5'
      : node.type === 'blockquote'
      ? 'border-r-[3px] border-[var(--accent)] pr-4 my-4 text-[var(--ink-muted)] ' + fontClass
      : fontClass + ' mb-3.5';

  return (
    <div
      ref={ref}
      contentEditable role="textbox" aria-multiline="true" aria-label="متن نوشته"
      suppressContentEditableWarning
      spellCheck={false}
      dir="rtl"
      data-node-id={node.id}
      data-kind={node.type}
      data-placeholder={
        isFirst && node.type === 'paragraph'
          ? 'بنویس... سکوت با توست.'
          : node.type === 'heading'
          ? 'عنوان بخش...'
          : node.type === 'blockquote'
          ? 'نقل‌قول...'
          : ''
      }
      onFocus={() => onFocusId(node.id)}
      onInput={handleInput}
      onKeyDown={handleKeyDown}
      onPaste={handlePaste}
      style={{ opacity: isDimmed ? 0.16 : 1, transition: 'opacity 0.28s ease' }}
      className={`hiss-editable font-editor w-full text-right outline-none whitespace-pre-wrap break-words min-h-[1.6em] caret-[var(--accent)] ${typeStyle}`}
    />
  );
});
TextBlock.displayName = 'TextBlock';

const TABLE_STYLE_OPTIONS: Array<{ id: TableStyle; label: string }> = [
  { id: 'latex', label: 'علمی (LaTeX)' },
  { id: 'normal', label: 'عادی' },
  { id: 'zebra', label: 'راه‌راه' },
  { id: 'minimal', label: 'مینیمال' },
  { id: 'editorial', label: 'سرتیتر تیره' },
];

const MATH_OPS: TableMathOp[] = ['none', 'sum', 'avg', 'min', 'max', 'count'];

/* ============================================================================
   Interactive Visual Table Block (5 Styles + Reorder + Selective Math Summary!)
   ============================================================================ */
const EditableTableBlock: React.FC<{
  nodeId: string;
  table: ParsedTable;
  tableNum: number;
  isDimmed: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onMoveId: (id: string, dir: -1 | 1) => void;
  onChangeId: (id: string, next: ParsedTable) => void;
  onDeleteId: (id: string) => void;
  onFocusId: (id: string) => void;
}> = React.memo(({ nodeId, table, tableNum, isDimmed, canMoveUp, canMoveDown, onMoveId, onChangeId, onDeleteId, onFocusId }) => {
  const onChange = (next: ParsedTable) => onChangeId(nodeId, next);
  const onMove = (dir: -1 | 1) => onMoveId(nodeId, dir);
  const onDelete = () => onDeleteId(nodeId);
  const onFocus = () => onFocusId(nodeId);
  const [focusedCell, setFocusedCell] = useState<{ r: number; c: number } | null>(null);
  const style = table.style || 'latex';
  const isLatex = style === 'latex';
  const isNormal = style === 'normal';
  const isZebra = style === 'zebra';
  const isEditorial = style === 'editorial';
  const captionPos = table.captionPosition || 'top';
  const summaryEnabled = Boolean(table.summary?.enabled);
  const excludedSet = new Set(table.summary?.excludedRows || []);

  const toggleSummary = () => {
    if (summaryEnabled) {
      onChange({ ...table, summary: { enabled: false, ops: table.summary?.ops || [], excludedRows: [] } });
    } else {
      const ops: TableMathOp[] = table.headers.map(
        (_, i): TableMathOp => table.summary?.ops?.[i] || 'none',
      );
      const allNone = ops.every((o) => o === 'none');
      const nextOps: TableMathOp[] =
        allNone && ops.length > 0
          ? ops.map((_, i) => (i === ops.length - 1 ? 'sum' : 'none'))
          : ops;
      onChange({ ...table, summary: { enabled: true, ops: nextOps, excludedRows: [] } });
    }
  };

  const setColOp = (cIdx: number, op: TableMathOp) => {
    const ops = table.headers.map((_, i) => (i === cIdx ? op : table.summary?.ops?.[i] || 'none'));
    onChange({
      ...table,
      summary: {
        enabled: true,
        ops,
        excludedRows: table.summary?.excludedRows || [],
      },
    });
  };

  const toggleExcludeRow = (rIdx: number) => {
    const curr = new Set(table.summary?.excludedRows || []);
    if (curr.has(rIdx)) curr.delete(rIdx);
    else curr.add(rIdx);
    onChange({
      ...table,
      summary: {
        enabled: true,
        ops: table.summary?.ops || table.headers.map(() => 'none'),
        excludedRows: Array.from(curr),
      },
    });
  };

  const captionRow = (
    <div
      className={`flex flex-wrap items-center justify-center gap-1.5 text-sm ${
        captionPos === 'bottom' ? 'mt-2.5' : 'mb-2.5'
      }`}
    >
      <span className="font-bold text-[var(--ink)] shrink-0">
        جدول {toPersianDigits(tableNum)}:
      </span>
      <span className="inline-grid items-center max-w-full">
        <span
          aria-hidden="true"
          className="col-start-1 row-start-1 invisible whitespace-pre-wrap break-words px-1 min-w-[110px] text-center"
        >
          {table.caption || 'عنوان جدول...'}
        </span>
        <input
          type="text"
          dir="rtl"
          value={table.caption}
          onChange={(e) => onChange({ ...table, caption: e.target.value })}
          placeholder="عنوان جدول..."
          className="col-start-1 row-start-1 w-full bg-transparent outline-none text-center px-1 text-[var(--ink-muted)] placeholder:text-[var(--ink-faint)] focus:text-[var(--ink)] border-b border-transparent focus:border-[var(--border-strong)]"
        />
      </span>
    </div>
  );

  const tableFrameClass = isLatex
    ? 'border-t-2 border-b-2 border-[var(--ink)]'
    : isNormal
    ? 'border border-[var(--border-strong)]'
    : '';

  const theadRowClass = isLatex
    ? 'border-b border-[var(--ink)]'
    : isEditorial
    ? 'bg-[var(--ink)] text-[var(--bg)]'
    : isNormal
    ? 'bg-[var(--surface-subtle)] border-b border-[var(--border-strong)]'
    : style === 'minimal'
    ? 'border-b-2 border-[var(--accent)]'
    : 'bg-[var(--surface-subtle)] border-b border-[var(--border-strong)]';

  return (
    <div
      onClick={onFocus}
      style={{ opacity: isDimmed ? 0.35 : 1, transition: 'opacity 0.22s ease' }}
      className="group relative my-7 rounded-2xl py-2"
    >
      <div className="no-print flex flex-wrap items-center justify-between gap-2 mb-2 opacity-95 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100 transition-opacity text-[11px]">
        <div className="flex flex-wrap items-center gap-1">
          {/* Style selector (LaTeX first, then Normal, Zebra, Minimal, Editorial) */}
          <select
            value={style}
            onChange={(e) => onChange({ ...table, style: e.target.value as TableStyle })}
            className="rounded-lg bg-[var(--surface-subtle)] hover:bg-[var(--surface-hover)] px-2 py-1 text-[var(--ink)] font-medium outline-none cursor-pointer"
          >
            {TABLE_STYLE_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                طرح: {opt.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() =>
              onChange({
                ...table,
                captionPosition: captionPos === 'top' ? 'bottom' : 'top',
              })
            }
            className="inline-flex items-center gap-1 rounded-lg bg-[var(--surface-subtle)] hover:bg-[var(--surface-hover)] px-2 py-1 text-[var(--ink)] cursor-pointer"
          >
            <ArrowUpDown className="w-3 h-3 text-[var(--accent)]" />
            {captionPos === 'top' ? 'عنوان: بالا' : 'عنوان: پایین'}
          </button>

          <button
            type="button"
            onClick={toggleSummary}
            className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 font-medium cursor-pointer ${
              summaryEnabled
                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'bg-[var(--surface-subtle)] hover:bg-[var(--surface-hover)] text-[var(--ink)]'
            }`}
          >
            <Calculator className="w-3 h-3" />
            محاسبات
          </button>

          {/* Calm badge inserter for focused cell (no per-cell hover jitter!) */}
          <span
            className="inline-flex items-center gap-0.5 rounded-lg bg-[var(--surface-subtle)] px-1 py-0.5"
            title="ابتدا روی سلول مورد نظر کلیک کنید، سپس تیک یا ضربدر بزنید"
          >
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                if (!focusedCell) return;
                const { r, c } = focusedCell;
                onChange({
                  ...table,
                  rows: table.rows.map((row, ri) =>
                    ri === r
                      ? table.headers.map((_, ci) => (ci === c ? (row[ci] === '✓' ? '' : '✓') : row[ci] || ''))
                      : row,
                  ),
                });
              }}
              disabled={!focusedCell}
              title="درج/حذف تیک (✓) در سلول فعال"
              className="w-5 h-5 rounded-md hover:bg-[#2F6653]/15 text-[#2F6653] text-[11px] font-bold flex items-center justify-center disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
            >
              ✓
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                if (!focusedCell) return;
                const { r, c } = focusedCell;
                onChange({
                  ...table,
                  rows: table.rows.map((row, ri) =>
                    ri === r
                      ? table.headers.map((_, ci) => (ci === c ? (row[ci] === '✗' ? '' : '✗') : row[ci] || ''))
                      : row,
                  ),
                });
              }}
              disabled={!focusedCell}
              title="درج/حذف ضربدر (✗) در سلول فعال"
              className="w-5 h-5 rounded-md hover:bg-[#B84032]/15 text-[#B84032] text-[11px] font-bold flex items-center justify-center disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
            >
              ✗
            </button>
          </span>

          <button
            type="button"
            onClick={() => onChange({ ...table, rows: [...table.rows, table.headers.map(() => '')] })}
            className="inline-flex items-center gap-0.5 rounded-lg bg-[var(--surface-subtle)] hover:bg-[var(--surface-hover)] px-2 py-1 text-[var(--ink)] cursor-pointer"
          >
            <Plus className="w-3 h-3" />
            سطر
          </button>
          <button
            type="button"
            onClick={() => {
              if (table.headers.length >= 6) return;
              onChange({
                ...table,
                headers: [...table.headers, `ستون ${toPersianDigits(table.headers.length + 1)}`],
                rows: table.rows.map((r) => [...r, '']),
                aligns: [...table.aligns, 'right'],
                summary: table.summary
                  ? { ...table.summary, ops: [...table.summary.ops, 'none'] }
                  : undefined,
              });
            }}
            className="inline-flex items-center gap-0.5 rounded-lg bg-[var(--surface-subtle)] hover:bg-[var(--surface-hover)] px-2 py-1 text-[var(--ink)] cursor-pointer"
          >
            <Plus className="w-3 h-3" />
            ستون
          </button>

          {/* Reorder table position inside document */}
          {(canMoveUp || canMoveDown) && (
            <span className="inline-flex items-center rounded-lg bg-[var(--surface-subtle)] px-0.5">
              <button
                type="button"
                disabled={!canMoveUp}
                onClick={() => onMove(-1)}
                title="جابه‌جایی جدول به بالا"
                className="p-1 text-[var(--ink-muted)] hover:text-[var(--ink)] disabled:opacity-30 cursor-pointer"
              >
                <ChevronUp className="w-3 h-3" />
              </button>
              <button
                type="button"
                disabled={!canMoveDown}
                onClick={() => onMove(1)}
                title="جابه‌جایی جدول به پایین"
                className="p-1 text-[var(--ink-muted)] hover:text-[var(--ink)] disabled:opacity-30 cursor-pointer"
              >
                <ChevronDown className="w-3 h-3" />
              </button>
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={onDelete}
          title="حذف جدول"
          aria-label="حذف جدول"
          className="inline-flex items-center gap-1 rounded-lg hover:bg-[#b84032]/10 text-[#b84032] px-2 py-1 cursor-pointer"
        >
          <Trash2 className="w-3 h-3" />
          حذف
        </button>
      </div>

      {captionPos === 'top' && captionRow}

      <div className="overflow-x-auto">
        <table dir="rtl" className={`w-full border-collapse font-editor text-sm sm:text-[15px] ${tableFrameClass}`}>
          <thead>
            <tr className={theadRowClass}>
              {summaryEnabled && (
                <th className="no-print w-7 text-center text-[10px] opacity-70" title="انتخاب سطرها برای محاسبه">
                  ✓
                </th>
              )}
              {table.headers.map((h, cIdx) => (
                <th
                  key={cIdx}
                  className={`relative p-1.5 text-right group/col ${
                    isNormal ? 'border-l border-[var(--border)] last:border-l-0' : ''
                  }`}
                >
                  <input
                    type="text"
                    dir="rtl"
                    value={h}
                    onChange={(e) =>
                      onChange({
                        ...table,
                        headers: table.headers.map((x, i) => (i === cIdx ? e.target.value : x)),
                      })
                    }
                    className={`w-full bg-transparent text-right font-bold px-2 py-1 outline-none rounded ${
                      isEditorial ? 'text-[var(--bg)]' : 'text-[var(--ink)] focus:bg-[var(--surface-subtle)]'
                    }`}
                  />
                  {table.headers.length > 2 && (
                    <button
                      type="button"
                      onClick={() =>
                        onChange({
                          ...table,
                          headers: table.headers.filter((_, i) => i !== cIdx),
                          rows: table.rows.map((r) => r.filter((_, i) => i !== cIdx)),
                          aligns: table.aligns.filter((_, i) => i !== cIdx),
                          summary: table.summary
                            ? { ...table.summary, ops: table.summary.ops.filter((_, i) => i !== cIdx) }
                            : undefined,
                        })
                      }
                      title="حذف ستون"
                      className="no-print absolute top-0.5 left-0.5 opacity-0 group-hover/col:opacity-100 text-[#b84032] p-0.5 cursor-pointer"
                    >
                      <Trash2 className="w-2.5 h-2.5" />
                    </button>
                  )}
                </th>
              ))}
              <th className="no-print w-6" />
            </tr>
          </thead>
          <tbody>
            {table.rows.map((r, rIdx) => {
              const isExcluded = summaryEnabled && excludedSet.has(rIdx);
              return (
                <tr
                  key={rIdx}
                  style={{ opacity: isExcluded ? 0.42 : 1 }}
                  className={`group/row transition-opacity ${
                    isNormal || style === 'minimal' || isEditorial
                      ? 'border-b border-[var(--border)] last:border-b-0'
                      : ''
                  } ${isZebra && rIdx % 2 === 1 ? 'bg-[var(--surface-subtle)]' : ''}`}
                >
                  {summaryEnabled && (
                    <td className="no-print text-center w-7">
                      <button
                        type="button"
                        onClick={() => toggleExcludeRow(rIdx)}
                        title={isExcluded ? 'وارد کردن این سطر در محاسبات' : 'خارج کردن این سطر از محاسبات'}
                        className={`w-4 h-4 rounded border inline-flex items-center justify-center cursor-pointer transition-colors ${
                          isExcluded
                            ? 'border-[var(--border-strong)] bg-transparent'
                            : 'border-[var(--accent)] bg-[var(--accent)] text-[var(--bg)]'
                        }`}
                      >
                        {!isExcluded && <Check className="w-2.5 h-2.5" />}
                      </button>
                    </td>
                  )}
                  {table.headers.map((_, cIdx) => (
                    <td
                      key={cIdx}
                      className={`p-1.5 text-right ${
                        isNormal ? 'border-l border-[var(--border)] last:border-l-0' : ''
                      }`}
                    >
                    <div className="flex items-center gap-1 group/cell">
                      {r[cIdx] === '✓' ? (
                        <button
                          type="button"
                          onFocus={() => setFocusedCell({ r: rIdx, c: cIdx })}
                          onClick={() => {
                            setFocusedCell({ r: rIdx, c: cIdx });
                            onChange({
                              ...table,
                              rows: table.rows.map((row, ri) =>
                                ri === rIdx
                                  ? table.headers.map((_, ci) => (ci === cIdx ? '✗' : row[ci] || ''))
                                  : row,
                              ),
                            });
                          }}
                          title="کلیک برای تغییر به ✗"
                          className={`mx-auto w-6 h-6 rounded-full bg-[#2F6653]/14 text-[#2F6653] inline-flex items-center justify-center font-bold text-xs cursor-pointer hover:opacity-80 ${
                            focusedCell?.r === rIdx && focusedCell?.c === cIdx ? 'ring-2 ring-[var(--accent)]/40' : ''
                          }`}
                        >
                          ✓
                        </button>
                      ) : r[cIdx] === '✗' ? (
                        <button
                          type="button"
                          onFocus={() => setFocusedCell({ r: rIdx, c: cIdx })}
                          onClick={() => {
                            setFocusedCell({ r: rIdx, c: cIdx });
                            onChange({
                              ...table,
                              rows: table.rows.map((row, ri) =>
                                ri === rIdx
                                  ? table.headers.map((_, ci) => (ci === cIdx ? '' : row[ci] || ''))
                                  : row,
                              ),
                            });
                          }}
                          title="کلیک برای پاک کردن"
                          className={`mx-auto w-6 h-6 rounded-full bg-[#B84032]/12 text-[#B84032] inline-flex items-center justify-center font-bold text-xs cursor-pointer hover:opacity-80 ${
                            focusedCell?.r === rIdx && focusedCell?.c === cIdx ? 'ring-2 ring-[var(--accent)]/40' : ''
                          }`}
                        >
                          ✗
                        </button>
                      ) : (
                        <input
                          type="text"
                          dir="rtl"
                          value={r[cIdx] || ''}
                          onFocus={() => setFocusedCell({ r: rIdx, c: cIdx })}
                          onClick={() => setFocusedCell({ r: rIdx, c: cIdx })}
                          onChange={(e) =>
                            onChange({
                              ...table,
                              rows: table.rows.map((row, ri) =>
                                ri === rIdx
                                  ? table.headers.map((_, ci) => (ci === cIdx ? e.target.value : row[ci] || ''))
                                  : row,
                              ),
                            })
                          }
                          placeholder="—"
                          className="w-full min-w-0 bg-transparent text-right px-2 py-1 outline-none focus:bg-[var(--surface-subtle)] rounded text-[var(--ink)] placeholder:text-[var(--ink-faint)]"
                        />
                      )}
                    </div>
                    </td>
                  ))}
                  <td className="no-print text-center w-6">
                    {table.rows.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          onChange({
                            ...table,
                            rows: table.rows.filter((_, i) => i !== rIdx),
                            summary: table.summary
                              ? {
                                  ...table.summary,
                                  excludedRows: (table.summary.excludedRows || [])
                                    .filter((i) => i !== rIdx)
                                    .map((i) => (i > rIdx ? i - 1 : i)),
                                }
                              : undefined,
                          })
                        }
                        title="حذف سطر"
                        className="opacity-0 group-hover/row:opacity-100 text-[var(--ink-muted)] hover:text-[#b84032] p-0.5 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>

          {/* Smart Math Summary Footer Row */}
          {summaryEnabled && (
            <tfoot>
              <tr className="border-t-2 border-[var(--border-strong)] bg-[var(--surface-subtle)]/75">
                <td className="no-print text-center text-[10px] font-bold text-[var(--accent)]">∑</td>
                {table.headers.map((_, cIdx) => {
                  const op = table.summary?.ops?.[cIdx] || 'none';
                  const computed = computeColumnMath(
                    table.rows,
                    cIdx,
                    op,
                    table.summary?.excludedRows || [],
                  );
                  return (
                    <td key={cIdx} className="p-1.5 text-right">
                      <div className="flex flex-col gap-0.5">
                        <select
                          value={op}
                          onChange={(e) => setColOp(cIdx, e.target.value as TableMathOp)}
                          className="no-print bg-transparent text-[10px] text-[var(--ink-muted)] outline-none cursor-pointer w-fit"
                        >
                          {MATH_OPS.map((mo) => (
                            <option key={mo} value={mo}>
                              {mo === 'none' ? 'بدون محاسبه' : MATH_OP_LABELS[mo]}
                            </option>
                          ))}
                        </select>
                        {op !== 'none' && (
                          <span className="text-xs font-bold text-[var(--ink)] persian-nums px-1">
                            {computed}
                          </span>
                        )}
                      </div>
                    </td>
                  );
                })}
                <td className="no-print" />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {captionPos === 'bottom' && captionRow}
    </div>
  );
});
EditableTableBlock.displayName = 'EditableTableBlock';

/* ============================================================================
   Main Rich Visual Block Editor
   ============================================================================ */
export const RichBlockEditor = React.forwardRef<RichBlockEditorHandle, RichBlockEditorProps>(
  (
    {
      docMode,
      nodes,
      footnotes,
      references,
      imagesMap,
      focusScope,
      typewriterMode,
      fontScale,
      polishHighlights,
      spellIssues,
      onChange,
      onStructuralDelete,
      onRequestAddReference,
      onPasteImage,
      onPasteLatexTable,
      onTypingActivity,
    },
    ref,
  ) => {
    const [activeNodeId, setActiveNodeId] = useState<string>(nodes[0]?.id || '');
    const editableRefs = useRef<Map<string, HTMLDivElement>>(new Map());
    const footnoteInputRefs = useRef<Map<string, HTMLTextAreaElement>>(new Map());
    const refInputRefs = useRef<Map<string, HTMLTextAreaElement>>(new Map());

    // BULLETPROOF SAVED CARET: remembers exact DOM Range BEFORE any modal steals focus!
    const savedRangeRef = useRef<{ nodeId: string; range: Range } | null>(null);

    // Drag-and-drop state for Academic References
    const [dragRefIdx, setDragRefIdx] = useState<number | null>(null);
    const [overRefIdx, setOverRefIdx] = useState<number | null>(null);

    // Rule-based detector for stale table/figure mentions after deletion!
    const [deletedHint, setDeletedHint] = useState<{ kind: 'table' | 'figure'; deletedNum: number } | null>(null);
    const refWarnings = useMemo<RefWarning[]>(
      () => scanTableFigureMentions(nodes, deletedHint),
      [nodes, deletedHint],
    );
    const warningsByNode = useMemo(() => {
      const m = new Map<string, RefWarning[]>();
      for (const w of refWarnings) {
        const arr = m.get(w.nodeId) || [];
        arr.push(w);
        m.set(w.nodeId, arr);
      }
      return m;
    }, [refWarnings]);

    const { ordered: orderedFootnotes, numById: rawFnNumById } = useMemo(
      () => getOrderedFootnotes(nodes, footnotes),
      [nodes, footnotes],
    );
    const rawRefNumById = useMemo(() => getReferenceNumMap(references), [references]);
    const badgeSig = useMemo(() => {
      const f = Array.from(rawFnNumById.entries()).map(([k, v]) => `f${k}:${v}`).join(',');
      const r = Array.from(rawRefNumById.entries()).map(([k, v]) => `r${k}:${v}`).join(',');
      return `${f}|${r}`;
    }, [rawFnNumById, rawRefNumById]);
    // Keep map object references stable when numbering did not change so memoized TextBlocks skip re-rendering.
    const stableBadgesRef = useRef<{ sig: string; fn: Map<string, number>; ref: Map<string, number> }>({
      sig: '',
      fn: rawFnNumById,
      ref: rawRefNumById,
    });
    if (stableBadgesRef.current.sig !== badgeSig) {
      stableBadgesRef.current = { sig: badgeSig, fn: rawFnNumById, ref: rawRefNumById };
    }
    const fnNumById = stableBadgesRef.current.fn;
    const refNumById = stableBadgesRef.current.ref;
    const tableNodeIndices = useMemo(
      () => nodes.flatMap((n, ni) => (n.type === 'table' ? [ni] : [])),
      [nodes],
    );
    const sectionNumById = useMemo(
      () => (docMode === 'article' ? computeSectionNumberMap(nodes) : new Map<string, string>()),
      [docMode, nodes],
    );
    const sectionOutline = useMemo(
      () =>
        docMode === 'article'
          ? nodes.flatMap((n) =>
              n.type === 'heading'
                ? [{ id: n.id, level: n.level, num: sectionNumById.get(n.id) || '', title: n.text.replace(/\{\{\/?font(?::[\w-]+)?\}\}/g, '').trim() }]
                : [],
            )
          : [],
      [docMode, nodes, sectionNumById],
    );

    const getSentenceRange = useCallback(
      (block: HTMLElement, caretNode: Node, caretOffset: number): Range | null => {
        if (!block.contains(caretNode)) return null;
        const prefix = document.createRange();
        prefix.selectNodeContents(block);
        prefix.setEnd(caretNode, caretOffset);
        const offset = prefix.toString().length;
        const text = block.textContent ?? '';
        if (!text.trim()) return null;
        let start = 0;
        let end = text.length;
        for (const match of text.matchAll(/[.!?؟؛\n]+(?:\s|$)/g)) {
          const boundary = match.index! + match[0].length;
          if (boundary >= offset) {
            end = boundary;
            break;
          }
          start = boundary;
        }
        while (end > start && /\s/.test(text[end - 1])) end--;
        while (start < end && /\s/.test(text[start])) start++;
        if (end <= start) return null;

        const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
        let pos = 0;
        let startNode: Node | null = null;
        let startOff = 0;
        let endNode: Node | null = null;
        let endOff = 0;
        for (let node = walker.nextNode(); node && pos <= end; node = walker.nextNode()) {
          const len = node.textContent?.length ?? 0;
          const next = pos + len;
          if (!startNode && next > start) {
            startNode = node;
            startOff = Math.max(0, start - pos);
          }
          if (next >= end && end > pos) {
            endNode = node;
            endOff = Math.min(len, end - pos);
            break;
          }
          pos = next;
        }
        if (!startNode || !endNode) return null;
        const range = document.createRange();
        range.setStart(startNode, startOff);
        range.setEnd(endNode, endOff);
        return range.collapsed ? null : range;
      },
      [],
    );

    // Highlight words changed by Persian Polish with real <mark> tags (works in ALL browsers + fades smoothly!)
    useEffect(() => {
      if (!polishHighlights || !Object.keys(polishHighlights.byNodeId).length) {
        editableRefs.current.forEach((el) => clearPolishMarks(el));
        return;
      }
      // Run after TextBlock's renderEditableDom effect commits the polished DOM text
      const raf = requestAnimationFrame(() => {
        for (const [nodeId, spans] of Object.entries(polishHighlights.byNodeId)) {
          const block = editableRefs.current.get(nodeId);
          if (block && spans.length) applyPolishMarks(block, spans);
        }
      });
      return () => {
        cancelAnimationFrame(raf);
      };
    }, [polishHighlights]);

    // Highlight the active sentence without rewriting the editable DOM or moving the caret.
    useEffect(()=>{
      if(focusScope!=='sentence'||!globalThis.CSS?.highlights||typeof Highlight==='undefined')return
      const update=()=>{
        CSS.highlights.delete('hiss-sentence')
        const selection=window.getSelection()
        const block=editableRefs.current.get(activeNodeId)
        if(!selection?.focusNode||!block?.contains(selection.focusNode))return
        const range=getSentenceRange(block,selection.focusNode,selection.focusOffset)
        if(range)CSS.highlights.set('hiss-sentence',new Highlight(range))
      }
      update()
      document.addEventListener('selectionchange',update)
      return ()=>{CSS.highlights.delete('hiss-sentence');document.removeEventListener('selectionchange',update)}
    },[activeNodeId,focusScope,nodes,getSentenceRange])

    // Paint live offline spellcheck underlines via CSS Custom Highlight API (works on all 9 fonts without mutating DOM!)
    useEffect(() => {
      if (!globalThis.CSS?.highlights || typeof Highlight === 'undefined') return;
      const buckets: Record<string, Range[]> = {
        'hiss-spell-error': [],
        'hiss-spell-halfspace': [],
        'hiss-spell-arabic': [],
        'hiss-spell-context': [],
        'hiss-spell-informal': [],
      };
      const isPersianWordLetter = (ch: string) => /[آأإءا-غف-کگپچژۀی]/.test(ch);
      const findWordAtBoundary = (haystack: string, needle: string, from: number): number => {
        if (!needle) return -1;
        const startsL = isPersianWordLetter(needle[0]);
        const endsL = isPersianWordLetter(needle[needle.length - 1]);
        let pos = from;
        while (pos <= haystack.length - needle.length) {
          const idx = haystack.indexOf(needle, pos);
          if (idx < 0) return -1;
          const before = idx > 0 ? haystack[idx - 1] : '';
          const after = idx + needle.length < haystack.length ? haystack[idx + needle.length] : '';
          if ((!startsL || !isPersianWordLetter(before)) && (!endsL || !isPersianWordLetter(after))) {
            return idx;
          }
          pos = idx + 1;
        }
        return -1;
      };
      const clearAll = () => {
        for (const name of Object.keys(buckets)) CSS.highlights.delete(name);
      };
      if (!spellIssues || spellIssues.length === 0) {
        clearAll();
        return;
      }

      const byBlock = new Map<string, SpellIssue[]>();
      for (const it of spellIssues) {
        let arr = byBlock.get(it.blockId);
        if (!arr) {
          arr = [];
          byBlock.set(it.blockId, arr);
        }
        arr.push(it);
      }

      for (const [blockId, list] of byBlock.entries()) {
        const block = editableRefs.current.get(blockId);
        if (!block) continue;
        const segments: Array<{ node: Text; start: number; end: number }> = [];
        let combined = '';
        const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          if (n instanceof Element) {
            if (n.matches('br,div,p,li,[data-fn-id],[data-ref-id]')) combined += '\n';
            continue;
          }
          const parentEl = n.parentElement;
          if (parentEl?.closest('[data-fn-id],[data-ref-id]')) continue;
          const t = n.textContent || '';
          if (!t) continue;
          segments.push({ node: n as Text, start: combined.length, end: combined.length + t.length });
          combined += t;
        }
        if (!segments.length) continue;

        let cursor = 0;
        const sorted = [...list].sort((a, b) => a.start - b.start);
        for (const issue of sorted) {
          const idx = findWordAtBoundary(combined, issue.word, cursor);
          if (idx < 0) continue;
          const endIdx = idx + issue.word.length;
          cursor = endIdx;
          const sSeg = segments.find((s) => s.end > idx);
          const eSeg = segments.find((s) => s.end >= endIdx && s.start < endIdx);
          if (!sSeg || !eSeg) continue;
          try {
            const r = document.createRange();
            r.setStart(sSeg.node, idx - sSeg.start);
            r.setEnd(eSeg.node, endIdx - eSeg.start);
            const target =
              issue.kind === 'halfspace'
                ? 'hiss-spell-halfspace'
                : issue.kind === 'arabic'
                ? 'hiss-spell-arabic'
                : issue.kind === 'context'
                ? 'hiss-spell-context'
                : issue.kind === 'informal'
                ? 'hiss-spell-informal'
                : 'hiss-spell-error';
            buckets[target].push(r);
          } catch {
            /* ignore detached range during rapid typing */
          }
        }
      }

      clearAll();
      for (const [name, ranges] of Object.entries(buckets)) {
        if (ranges.length > 0) CSS.highlights.set(name, new Highlight(...ranges));
      }
      return clearAll;
    }, [spellIssues, nodes]);

    // Continuously record latest valid caret Range inside any editable block in O(1)!
    useEffect(() => {
      const handleSelectionChange = () => {
        const sel = window.getSelection();
        if (!sel || sel.rangeCount === 0) return;
        const range = sel.getRangeAt(0);
        const container = range.commonAncestorContainer;
        const hostEl =
          container.nodeType === Node.ELEMENT_NODE
            ? (container as HTMLElement)
            : container.parentElement;
        const blockEl = hostEl?.closest('[data-node-id]') as HTMLElement | null;
        const nodeId = blockEl?.dataset.nodeId;
        if (nodeId && editableRefs.current.get(nodeId) === blockEl) {
          savedRangeRef.current = { nodeId, range: range.cloneRange() };
        }
      };
      document.addEventListener('selectionchange', handleSelectionChange);
      return () => document.removeEventListener('selectionchange', handleSelectionChange);
    }, []);

    const registerRef = useCallback((id: string, el: HTMLDivElement | null) => {
      if (el) editableRefs.current.set(id, el);
      else editableRefs.current.delete(id);
    }, []);

    const centerCaret = useCallback(
      (nodeId?: string, force = false) => {
        if (!typewriterMode && !force) return;
        let targetY: number | null = null;
        const sel = window.getSelection();
        if (sel && sel.rangeCount > 0) {
          const r = sel.getRangeAt(0).cloneRange();
          r.collapse(true);
          const rects = r.getClientRects();
          if (rects.length > 0 && rects[0].height > 0) {
            targetY = window.scrollY + rects[0].top + rects[0].height / 2 - window.innerHeight * 0.44;
          }
        }
        if (targetY === null && nodeId) {
          const el = editableRefs.current.get(nodeId);
          if (el) {
            const rect = el.getBoundingClientRect();
            targetY = window.scrollY + rect.top + Math.min(rect.height / 2, 24) - window.innerHeight * 0.44;
          }
        }
        if (targetY !== null) {
          window.scrollTo({ top: Math.max(0, targetY), behavior: 'smooth' });
        }
      },
      [typewriterMode],
    );

    // Re-center IMMEDIATELY when Typewriter Mode is toggled ON!
    useEffect(() => {
      if (!typewriterMode) return;
      const t = window.setTimeout(() => {
        centerCaret(activeNodeId || nodes[0]?.id, true);
      }, 60);
      return () => window.clearTimeout(t);
    }, [typewriterMode]);

    const focusFootnoteInput = useCallback((fnId: string) => {
      const inp = footnoteInputRefs.current.get(fnId);
      if (inp) {
        inp.scrollIntoView({ behavior: 'smooth', block: 'center' });
        window.setTimeout(() => inp.focus(), 180);
      }
    }, []);

    const focusRefInput = useCallback((refId: string) => {
      const inp = refInputRefs.current.get(refId);
      if (inp) {
        inp.scrollIntoView({ behavior: 'smooth', block: 'center' });
        window.setTimeout(() => inp.focus(), 180);
      }
    }, []);

    /**
     * Insert an inline non-editable element (`<sup>` footnote OR `[۱]` citation chip)
     * EXACTLY at the saved caret/selection end — NEVER jumping to end of paragraph!
     */
    const insertInlineAtSavedCaret = (
      inlineEl: HTMLElement,
      onAfter: () => void,
    ) => {
      const saved = savedRangeRef.current;
      let targetId = saved?.nodeId || activeNodeId;
      let el = targetId ? editableRefs.current.get(targetId) : undefined;

      if (!el) {
        const lastTextNode = [...nodes].reverse().find(
          (n) => n.type === 'paragraph' || n.type === 'heading' || n.type === 'blockquote',
        );
        if (!lastTextNode) return;
        targetId = lastTextNode.id;
        el = editableRefs.current.get(targetId);
      }
      if (!el) return;

      if (saved && saved.nodeId === targetId && el.contains(saved.range.commonAncestorContainer)) {
        const range = saved.range.cloneRange();
        // Always collapse to END of the selected word so the word is KEPT intact and marker lands right beside it!
        range.collapse(false);
        range.insertNode(inlineEl);
        // Move saved caret cleanly right AFTER the inserted chip
        range.setStartAfter(inlineEl);
        range.collapse(true);
        savedRangeRef.current = { nodeId: targetId, range: range.cloneRange() };
      } else {
        el.appendChild(inlineEl);
      }

      const updatedText = serializeEditable(el);
      const nextNodes = nodes.map((n) =>
        n.id === targetId && (n.type === 'paragraph' || n.type === 'heading' || n.type === 'blockquote')
          ? { ...n, text: updatedText }
          : n,
      );
      onChange(nextNodes, footnotes, references);
      onAfter();
    };

    useImperativeHandle(ref, () => ({
      captureSelection: () => {
        const sel = window.getSelection();
        if (!sel || sel.rangeCount === 0) return;
        const range = sel.getRangeAt(0);
        for (const [nodeId, el] of editableRefs.current.entries()) {
          if (el.contains(range.commonAncestorContainer)) {
            savedRangeRef.current = { nodeId, range: range.cloneRange() };
            return;
          }
        }
      },
      insertFootnoteRefAtSavedCaret: (fnId: string) => {
        const existingNum = fnNumById.get(fnId);
        const sup = createFootnoteSupEl(
          fnId,
          existingNum ?? orderedFootnotes.length + 1,
          focusFootnoteInput,
        );
        insertInlineAtSavedCaret(sup, () => {
          window.setTimeout(() => focusFootnoteInput(fnId), 80);
        });
      },
      insertReferenceCiteAtSavedCaret: (refId: string) => {
        const num = refNumById.get(refId) ?? references.length;
        const span = createCiteSpanEl(refId, num, focusRefInput);
        insertInlineAtSavedCaret(span, () => {});
      },
      insertNodeAfterActive: (newNode: DocNode) => {
        const idx = nodes.findIndex((n) => n.id === activeNodeId);
        const insertAt = idx >= 0 ? idx + 1 : nodes.length;
        const trailingP: DocNode = { id: makeNodeId('p'), type: 'paragraph', text: '' };
        onChange(
          [...nodes.slice(0, insertAt), newNode, trailingP, ...nodes.slice(insertAt)],
          footnotes,
          references,
        );
        setActiveNodeId(trailingP.id);
      },
      focusFirstBlock: () => {
        const first = nodes[0];
        if (first) editableRefs.current.get(first.id)?.focus();
      },
      focusNodeById: (nodeId: string) => {
        const el = editableRefs.current.get(nodeId);
        if (!el) return;
        setActiveNodeId(nodeId);
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el.focus({ preventScroll: true });
      },
      centerActiveCaretNow: () => {
        centerCaret(activeNodeId || nodes[0]?.id, true);
      },
      execFormat: (cmd) => {
        const saved = savedRangeRef.current;
        const targetId = saved?.nodeId || activeNodeId;
        const el = targetId ? editableRefs.current.get(targetId) : undefined;
        if (!el) return;
        el.focus();
        if (saved && el.contains(saved.range.commonAncestorContainer)) {
          const sel = window.getSelection();
          if (sel) {
            let nextRange = saved.range.cloneRange();
            if ((cmd === 'bold' || cmd === 'italic') && nextRange.collapsed && focusScope === 'sentence') {
              const sentenceRange = getSentenceRange(el, nextRange.startContainer, nextRange.startOffset);
              if (sentenceRange) nextRange = sentenceRange;
            }
            sel.removeAllRanges();
            sel.addRange(nextRange);
          }
        }
        if (cmd === 'bold') document.execCommand('bold');
        else if (cmd === 'italic') document.execCommand('italic');
        else if (cmd === 'ul') document.execCommand('insertUnorderedList');
        else if (cmd === 'ol') document.execCommand('insertOrderedList');
        else if (cmd === 'outdent') document.execCommand('outdent');
        else if (cmd === 'indent') {
          const sel = window.getSelection();
          const li = (
            sel?.anchorNode?.nodeType === Node.ELEMENT_NODE
              ? (sel.anchorNode as HTMLElement)
              : sel?.anchorNode?.parentElement
          )?.closest('li');
          let depth = 0;
          let p = li?.parentElement;
          while (p && p !== el) {
            if (p.tagName === 'UL' || p.tagName === 'OL') depth++;
            p = p.parentElement;
          }
          if (depth < 3) document.execCommand('indent');
        }
        const nextText = serializeEditable(el);
        updateNode(targetId, {
          ...(nodes.find((n) => n.id === targetId) as Extract<DocNode, { type: 'paragraph' | 'heading' | 'blockquote' }>),
          text: nextText,
        });
      },
      getSelectionFont: () => {
        const saved = savedRangeRef.current;
        const targetId = saved?.nodeId || activeNodeId;
        const el = targetId ? editableRefs.current.get(targetId) : undefined;
        const node = saved?.range.commonAncestorContainer;
        if (!el || !node || !el.contains(node)) return null;
        const startEl =
          node.nodeType === Node.ELEMENT_NODE ? (node as HTMLElement) : node.parentElement;
        const span = startEl?.closest('span[data-font-id]') as HTMLElement | null;
        if (!span || !el.contains(span)) return null;
        const fid = span.dataset.fontId || '';
        return isFontFamilyId(fid) ? fid : null;
      },
      execFont: (fontId) => {
        const saved = savedRangeRef.current;
        const targetId = saved?.nodeId || activeNodeId;
        const el = targetId ? editableRefs.current.get(targetId) : undefined;
        if (!el || !saved || !el.contains(saved.range.commonAncestorContainer)) return false;
        let range = saved.range.cloneRange();
        if (range.collapsed) {
          if (focusScope === 'sentence') {
            const sentenceRange = getSentenceRange(el, range.startContainer, range.startOffset);
            if (!sentenceRange) return false;
            range = sentenceRange;
          } else {
            return false;
          }
        }
        el.focus();
        const unwrapNestedFonts = (root: ParentNode) => {
          root.querySelectorAll('span[data-font-id]').forEach((inner) => {
            const parent = inner.parentNode;
            if (!parent) return;
            while (inner.firstChild) parent.insertBefore(inner.firstChild, inner);
            parent.removeChild(inner);
          });
        };
        const sel = window.getSelection();
        if (fontId === null) {
          // If the entire selection sits inside a single font span, unwrap it cleanly when fully selected or reset fragment.
          const ancestor =
            range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
              ? (range.commonAncestorContainer as HTMLElement)
              : range.commonAncestorContainer.parentElement;
          const wrapping = ancestor?.closest('span[data-font-id]') as HTMLElement | null;
          if (wrapping && el.contains(wrapping) && range.toString() === wrapping.textContent) {
            const parent = wrapping.parentNode;
            if (parent) {
              const nextRange = document.createRange();
              const first = wrapping.firstChild;
              const last = wrapping.lastChild;
              while (wrapping.firstChild) parent.insertBefore(wrapping.firstChild, wrapping);
              parent.removeChild(wrapping);
              if (first && last) {
                nextRange.setStartBefore(first);
                nextRange.setEndAfter(last);
                if (sel) {
                  sel.removeAllRanges();
                  sel.addRange(nextRange);
                }
                savedRangeRef.current = { nodeId: targetId, range: nextRange.cloneRange() };
              }
            }
          } else {
            const frag = range.extractContents();
            unwrapNestedFonts(frag);
            const first = frag.firstChild;
            const last = frag.lastChild;
            range.insertNode(frag);
            if (first && last) {
              const nextRange = document.createRange();
              nextRange.setStartBefore(first);
              nextRange.setEndAfter(last);
              if (sel) {
                sel.removeAllRanges();
                sel.addRange(nextRange);
              }
              savedRangeRef.current = { nodeId: targetId, range: nextRange.cloneRange() };
            }
          }
        } else {
          const frag = range.extractContents();
          unwrapNestedFonts(frag);
          const span = document.createElement('span');
          span.dataset.fontId = fontId;
          span.style.fontFamily = getFontOption(fontId).cssFamily;
          span.appendChild(frag);
          range.insertNode(span);
          const nextRange = document.createRange();
          nextRange.selectNodeContents(span);
          if (sel) {
            sel.removeAllRanges();
            sel.addRange(nextRange);
          }
          savedRangeRef.current = { nodeId: targetId, range: nextRange.cloneRange() };
        }
        const nextText = serializeEditable(el);
        const currentNode = nodes.find((n) => n.id === targetId);
        if (currentNode && (currentNode.type === 'paragraph' || currentNode.type === 'heading' || currentNode.type === 'blockquote')) {
          updateNode(targetId, { ...currentNode, text: nextText });
        }
        return true;
      },
      insertOrConvertSection: (level) => {
        const targetId = savedRangeRef.current?.nodeId || activeNodeId;
        const targetIdx = nodes.findIndex((n) => n.id === targetId);
        if (level === 'paragraph') {
          if (targetIdx < 0) return;
          const target = nodes[targetIdx];
          if (target.type === 'heading') {
            updateNode(target.id, { id: target.id, type: 'paragraph', text: target.text });
          }
          return;
        }
        const target = targetIdx >= 0 ? nodes[targetIdx] : null;
        if (target && (target.type === 'paragraph' || target.type === 'heading' || target.type === 'blockquote')) {
          updateNode(target.id, { id: target.id, type: 'heading', level, text: target.text });
          window.setTimeout(() => editableRefs.current.get(target.id)?.focus(), 15);
          return;
        }
        const newH: DocNode = { id: makeNodeId('h'), type: 'heading', level, text: '' };
        const insertAt = targetIdx >= 0 ? targetIdx + 1 : nodes.length;
        onChange([...nodes.slice(0, insertAt), newH, ...nodes.slice(insertAt)], footnotes, references);
        setActiveNodeId(newH.id);
        window.setTimeout(() => editableRefs.current.get(newH.id)?.focus(), 20);
      },
    }));

    const nodesRef = useRef(nodes);
    const footnotesRef = useRef(footnotes);
    const referencesRef = useRef(references);
    const onChangeRef = useRef(onChange);
    const onStructuralDeleteRef = useRef(onStructuralDelete);
    const typewriterModeRef = useRef(typewriterMode);
    const centerCaretRef = useRef(centerCaret);
    nodesRef.current = nodes;
    footnotesRef.current = footnotes;
    referencesRef.current = references;
    onChangeRef.current = onChange;
    onStructuralDeleteRef.current = onStructuralDelete;
    typewriterModeRef.current = typewriterMode;
    centerCaretRef.current = centerCaret;

    const updateNode = useCallback((id: string, nextNode: DocNode) => {
      onChangeRef.current(
        nodesRef.current.map((n) => (n.id === id ? nextNode : n)),
        footnotesRef.current,
        referencesRef.current,
      );
    }, []);

    const deleteNode = useCallback((id: string) => {
      const currNodes = nodesRef.current;
      const target = currNodes.find((n) => n.id === id);
      let label = 'بخش حذف شد.';
      if (target && target.type === 'table') {
        const num = currNodes.slice(0, currNodes.indexOf(target) + 1).filter((n) => n.type === 'table').length;
        setDeletedHint({ kind: 'table', deletedNum: num });
        label = 'جدول حذف شد.';
      } else if (target && target.type === 'image') {
        const num = currNodes.slice(0, currNodes.indexOf(target) + 1).filter((n) => n.type === 'image').length;
        setDeletedHint({ kind: 'figure', deletedNum: num });
        label = 'تصویر حذف شد.';
      }
      const nextNodes =
        currNodes.length <= 1
          ? [{ id: makeNodeId('p'), type: 'paragraph' as const, text: '' }]
          : currNodes.filter((n) => n.id !== id);
      if ((target?.type === 'table' || target?.type === 'image') && onStructuralDeleteRef.current) {
        onStructuralDeleteRef.current(label, nextNodes, footnotesRef.current, referencesRef.current);
      } else {
        onChangeRef.current(nextNodes, footnotesRef.current, referencesRef.current);
      }
    }, []);

    const handleNodeFocus = useCallback((id: string) => {
      setActiveNodeId(id);
      centerCaretRef.current(id);
    }, []);

    const handleNodeUpdateText = useCallback((id: string, txt: string) => {
      const target = nodesRef.current.find((n) => n.id === id);
      if (!target || (target.type !== 'paragraph' && target.type !== 'heading' && target.type !== 'blockquote')) return;
      if (target.text === txt) return;
      updateNode(id, { ...target, text: txt });
      if (typewriterModeRef.current) requestAnimationFrame(() => centerCaretRef.current(id));
    }, [updateNode]);

    const handleNodeConvert = useCallback((id: string, nextNode: DocNode) => {
      updateNode(id, nextNode);
      window.setTimeout(() => editableRefs.current.get(nextNode.id)?.focus(), 10);
    }, [updateNode]);

    const handleNodeEnter = useCallback((id: string) => {
      const currNodes = nodesRef.current;
      const idx = currNodes.findIndex((n) => n.id === id);
      if (idx < 0) return;
      const newP: DocNode = { id: makeNodeId('p'), type: 'paragraph', text: '' };
      onChangeRef.current(
        [...currNodes.slice(0, idx + 1), newP, ...currNodes.slice(idx + 1)],
        footnotesRef.current,
        referencesRef.current,
      );
      setActiveNodeId(newP.id);
      window.setTimeout(() => {
        editableRefs.current.get(newP.id)?.focus();
        centerCaretRef.current(newP.id);
      }, 20);
    }, []);

    const handleNodeBackspace = useCallback((id: string) => {
      const currNodes = nodesRef.current;
      const idx = currNodes.findIndex((n) => n.id === id);
      if (idx > 0) {
        const prevId = currNodes[idx - 1].id;
        deleteNode(id);
        setActiveNodeId(prevId);
        window.setTimeout(() => editableRefs.current.get(prevId)?.focus(), 15);
      }
    }, [deleteNode]);

    const handleTableMove = useCallback((id: string, dir: -1 | 1) => {
      const currNodes = nodesRef.current;
      const idx = currNodes.findIndex((n) => n.id === id);
      if (idx < 0) return;
      const tIndices = currNodes.flatMap((n, ni) => (n.type === 'table' ? [ni] : []));
      const order = tIndices.indexOf(idx);
      const targetIdx = tIndices[order + dir];
      if (targetIdx === undefined) return;
      const copy = [...currNodes];
      const tmp = copy[idx];
      copy[idx] = copy[targetIdx];
      copy[targetIdx] = tmp;
      onChangeRef.current(copy, footnotesRef.current, referencesRef.current);
    }, []);

    const handleTableChange = useCallback((id: string, nextTable: ParsedTable) => {
      const target = nodesRef.current.find((n) => n.id === id);
      if (!target || target.type !== 'table') return;
      updateNode(id, { ...target, table: nextTable });
    }, [updateNode]);

    const handleTableFocus = useCallback((id: string) => {
      setActiveNodeId(id);
    }, []);

    const removeFootnote = (fnId: string) => {
      const cleanedNodes = nodes.map((n) =>
        n.type === 'paragraph' || n.type === 'heading' || n.type === 'blockquote'
          ? { ...n, text: n.text.replace(new RegExp(`\\[\\^${fnId}\\]`, 'g'), '') }
          : n,
      );
      const nextFootnotes = footnotes.filter((f) => f.id !== fnId);
      if (onStructuralDelete) {
        onStructuralDelete('پاورقی حذف شد.', cleanedNodes, nextFootnotes, references);
      } else {
        onChange(cleanedNodes, nextFootnotes, references);
      }
    };

    const reorderReferences = (fromIdx: number, toIdx: number) => {
      if (fromIdx === toIdx || toIdx < 0 || toIdx >= references.length) return;
      const next = [...references];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      // Instant auto-renumbering across ALL `[@ref_id]` chips in prose!
      onChange(nodes, footnotes, next);
    };

    const removeReference = (refId: string) => {
      const cleanedNodes = nodes.map((n) =>
        n.type === 'paragraph' || n.type === 'heading' || n.type === 'blockquote'
          ? { ...n, text: n.text.replace(new RegExp(`\\[@${refId}\\]`, 'g'), '') }
          : n,
      );
      const nextRefs = references.filter((r) => r.id !== refId);
      if (onStructuralDelete) {
        onStructuralDelete('منبع حذف شد.', cleanedNodes, footnotes, nextRefs);
      } else {
        onChange(cleanedNodes, footnotes, nextRefs);
      }
    };

    let figNum = 0;
    let tblNum = 0;

    return (
      <div
        className={`w-full transition-all duration-300 ${
          typewriterMode ? 'pt-[26vh] pb-[56vh]' : 'pb-36'
        }`}
      >
        {/* Compact Article Mode Outline Strip (ONLY shown in article mode with headings!) */}
        {docMode === 'article' && sectionOutline.length > 0 && (
          <nav
            aria-label="فهرست بخش‌های مقاله"
            className="no-print mb-6 rounded-2xl border border-[var(--border)] bg-[var(--bg-elevated)]/85 px-3.5 py-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px]"
          >
            <span className="font-bold text-[var(--ink-muted)] shrink-0">بخش‌ها:</span>
            {sectionOutline.map((sec) => (
              <button
                key={sec.id}
                type="button"
                onClick={() => {
                  const el = editableRefs.current.get(sec.id);
                  if (el) {
                    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    el.focus();
                    setActiveNodeId(sec.id);
                  }
                }}
                className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 hover:bg-[var(--surface-hover)] transition-colors cursor-pointer ${
                  sec.level === 1
                    ? 'font-bold text-[var(--ink)]'
                    : sec.level === 2
                    ? 'text-[var(--ink)]/85'
                    : 'text-[var(--ink-muted)]'
                }`}
              >
                <span dir="ltr" className="text-[var(--accent)] font-bold">
                  {toPersianDigits(sec.num)}
                </span>
                <span className="truncate max-w-[140px]">{sec.title || 'بدون عنوان'}</span>
              </button>
            ))}
          </nav>
        )}

        {/* Whisper Rule-Based Warning Banner when prose mentions a removed/shifted table or figure */}
        {refWarnings.length > 0 && (
          <div className="no-print mb-5 rounded-2xl border border-[#D49B35]/35 bg-[#D49B35]/10 px-4 py-2.5 flex items-start justify-between gap-3 text-xs text-[#6B4A0C]">
            <div className="flex items-start gap-2 leading-6">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-1 text-[#B97B12]" />
              <div>
                <span className="font-bold">بررسی خودکار ارجاع‌ها:</span>{' '}
                {refWarnings[0].reason}
                {refWarnings.length > 1 && (
                  <span className="mr-1.5 opacity-80">
                    (+{toPersianDigits(refWarnings.length - 1)} مورد دیگر با خط زرد مشخص شده‌اند)
                  </span>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setDeletedHint(null)}
              className="shrink-0 text-[11px] font-bold underline underline-offset-4 cursor-pointer"
            >
              بررسی شد
            </button>
          </div>
        )}

        {/* Visual Editable Blocks */}
        <div className="hiss-blocks-list space-y-1">
          {nodes.map((node, index) => {
            const isDimmed =
              focusScope !== 'off' && activeNodeId !== '' && node.id !== activeNodeId;

            if (node.type === 'image') {
              figNum++;
              const currentFig = figNum;
              const imgId = node.src.startsWith('hiss-img:')
                ? node.src.slice('hiss-img:'.length)
                : '';
              const resolved = imgId ? imagesMap[imgId]?.dataUrl || '' : '';
              const imgCapPos = node.captionPosition || 'bottom';

              const imgCaptionEl = (
                <figcaption
                  className={`${
                    imgCapPos === 'top' ? 'mb-2.5' : 'mt-2.5'
                  } flex flex-wrap items-center justify-center gap-1.5 text-xs text-[var(--ink-muted)]`}
                >
                  <span className="font-bold text-[var(--ink)] shrink-0">
                    شکل {toPersianDigits(currentFig)}:
                  </span>
                  <span className="inline-grid items-center max-w-full">
                    <span
                      aria-hidden="true"
                      className="col-start-1 row-start-1 invisible whitespace-pre-wrap break-words px-1 min-w-[110px] text-center"
                    >
                      {node.caption || 'توضیح تصویر...'}
                    </span>
                    <input
                      type="text"
                      dir="rtl"
                      value={node.caption}
                      onChange={(e) => updateNode(node.id, { ...node, caption: e.target.value })}
                      placeholder="توضیح تصویر..."
                      className="col-start-1 row-start-1 w-full bg-transparent outline-none text-center px-1 border-b border-transparent focus:border-[var(--border-strong)]"
                    />
                  </span>
                </figcaption>
              );

              return (
                <figure
                  key={node.id}
                  onClick={() => setActiveNodeId(node.id)}
                  style={{ opacity: isDimmed ? 0.35 : 1, transition: 'opacity 0.22s ease' }}
                  className="group relative my-7 text-center"
                >
                  {/* Touch- & hover-friendly caption position + delete bar */}
                  <div className="no-print flex items-center justify-center gap-1.5 mb-2 opacity-90 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100 transition-opacity text-[11px]">
                    <button
                      type="button"
                      onClick={() =>
                        updateNode(node.id, {
                          ...node,
                          captionPosition: imgCapPos === 'top' ? 'bottom' : 'top',
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-lg bg-[var(--surface-subtle)] hover:bg-[var(--surface-hover)] px-2.5 py-1 text-[var(--ink)] cursor-pointer"
                    >
                      <ArrowUpDown className="w-3 h-3 text-[var(--accent)]" />
                      {imgCapPos === 'top' ? 'عنوان شکل: بالا' : 'عنوان شکل: پایین'}
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteNode(node.id)}
                      title="حذف تصویر"
                      className="inline-flex items-center gap-1 rounded-lg hover:bg-[#b84032]/10 text-[#b84032] px-2 py-1 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      حذف
                    </button>
                  </div>

                  {imgCapPos === 'top' && imgCaptionEl}

                  {resolved ? (
                    <img
                      src={resolved}
                      alt={node.caption}
                      className="inline-block max-w-full max-h-[460px] rounded-xl border border-[var(--border)] shadow-[0_10px_28px_-18px_rgba(0,0,0,0.25)]"
                    />
                  ) : (
                    <div className="py-10 rounded-xl border border-dashed border-[var(--border-strong)] text-xs text-[var(--ink-muted)]">
                      تصویر در حافظه مرورگر پیدا نشد.
                    </div>
                  )}

                  {imgCapPos === 'bottom' && imgCaptionEl}
                </figure>
              );
            }

            if (node.type === 'table') {
              tblNum++;
              const myTableOrder = tableNodeIndices.indexOf(index);
              return (
                <EditableTableBlock
                  key={node.id}
                  nodeId={node.id}
                  table={node.table}
                  tableNum={tblNum}
                  isDimmed={isDimmed}
                  canMoveUp={myTableOrder > 0}
                  canMoveDown={myTableOrder < tableNodeIndices.length - 1}
                  onMoveId={handleTableMove}
                  onFocusId={handleTableFocus}
                  onChangeId={handleTableChange}
                  onDeleteId={deleteNode}
                />
              );
            }

            const nodeWarnings = warningsByNode.get(node.id);
            const secNum = docMode === 'article' && node.type === 'heading' ? sectionNumById.get(node.id) : undefined;
            return (
              <div
                key={node.id}
                className={`${
                  nodeWarnings && nodeWarnings.length > 0
                    ? 'no-print-border rounded-xl border-r-2 border-[#D49B35] bg-[#D49B35]/6 pr-2.5 -mr-2.5'
                    : ''
                } ${secNum ? 'group/sec flex items-start gap-2.5' : ''}`}
              >
                {secNum && (
                  <div
                    contentEditable={false}
                    className={`select-none shrink-0 flex flex-col items-end gap-1 ${
                      node.type === 'heading' && node.level === 1
                        ? 'mt-7 text-xl sm:text-2xl font-bold'
                        : node.type === 'heading' && node.level === 2
                        ? 'mt-5.5 text-lg sm:text-xl font-bold'
                        : 'mt-4.5 text-base sm:text-lg font-semibold'
                    }`}
                  >
                    <span dir="ltr" className="text-[var(--accent)] leading-[1.45] persian-nums">
                      {toPersianDigits(secNum)}
                    </span>
                    <div className="no-print opacity-0 group-hover/sec:opacity-100 group-focus-within/sec:opacity-100 transition-opacity flex items-center gap-0.5 text-[9.5px] font-medium">
                      {([1, 2, 3] as const).map((lvl) => (
                        <button
                          key={lvl}
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() =>
                            updateNode(node.id, {
                              ...(node as Extract<DocNode, { type: 'heading' }>),
                              level: lvl,
                            })
                          }
                          title={`سطح ${toPersianDigits(lvl)}`}
                          className={`rounded px-1 py-0.5 cursor-pointer ${
                            node.type === 'heading' && node.level === lvl
                              ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-bold'
                              : 'bg-[var(--surface-subtle)] text-[var(--ink-muted)] hover:text-[var(--ink)]'
                          }`}
                        >
                          {lvl === 1 ? '۱' : lvl === 2 ? '۱.۱' : '۱.۱.۱'}
                        </button>
                      ))}
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => updateNode(node.id, { id: node.id, type: 'paragraph', text: node.text })}
                        title="تبدیل به متن عادی"
                        className="rounded px-1 py-0.5 bg-[var(--surface-subtle)] text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer"
                      >
                        متن
                      </button>
                    </div>
                  </div>
                )}
                <div className={secNum ? 'flex-1 min-w-0' : ''}>
                <TextBlock
                  node={node}
                  fnNumById={fnNumById}
                  refNumById={refNumById}
                  badgeSig={badgeSig}
                  isDimmed={isDimmed}
                  fontClass={FONT_CLASS[fontScale]}
                  isFirst={index === 0}
                  onRegisterRef={registerRef}
                  onFocusId={handleNodeFocus}
                  onUpdateTextId={handleNodeUpdateText}
                  onConvertId={handleNodeConvert}
                  onEnterId={handleNodeEnter}
                  onBackspaceId={handleNodeBackspace}
                  onClickFootnote={focusFootnoteInput}
                  onClickRef={focusRefInput}
                  onPasteImage={onPasteImage}
                  onPasteLatexTable={onPasteLatexTable}
                  onTypingActivity={onTypingActivity}
                />
                {nodeWarnings && nodeWarnings.length > 0 && (
                  <div className="no-print -mt-2 mb-2 text-[10px] text-[#9B6610] flex flex-wrap gap-1.5">
                    {nodeWarnings.map((w, wi) => (
                      <span
                        key={wi}
                        className="inline-flex items-center gap-1 rounded-full bg-[#D49B35]/15 px-2 py-0.5"
                      >
                        <AlertTriangle className="w-2.5 h-2.5" />
                        {w.matchText} نیازمند بازبینی
                      </span>
                    ))}
                  </div>
                )}
                </div>
              </div>
            );
          })}
        </div>

        {/* ====================================================================
            STRICTLY LEFT-ALIGNED ENGLISH FOOTNOTES PANEL (1. X / 2. x / 3. ...)
            ==================================================================== */}
        {orderedFootnotes.length > 0 && (
          <section className="hiss-footnotes mt-14 pt-5 border-t border-[var(--border-strong)]" dir="ltr">
            <div className="hiss-fn-title">Footnotes</div>
            <div className="space-y-2">
              {orderedFootnotes.map((fn) => (
                <div key={fn.id} className="hiss-fn-item group" dir="ltr">
                  <span className="hiss-fn-num">{fn.num}.</span>
                  <textarea
                    ref={(el) => {
                      if (el) footnoteInputRefs.current.set(fn.id, el);
                      else footnoteInputRefs.current.delete(fn.id);
                    }}
                    rows={1}
                    dir="auto"
                    value={fn.text}
                    placeholder="Footnote text..."
                    onChange={(e) =>
                      onChange(
                        nodes,
                        footnotes.map((f) => (f.id === fn.id ? { ...f, text: e.target.value } : f)),
                        references,
                      )
                    }
                    onInput={(e) => {
                      const t = e.currentTarget;
                      t.style.height = 'auto';
                      t.style.height = `${t.scrollHeight}px`;
                    }}
                    className="flex-1 bg-transparent outline-none resize-none text-left text-[13px] leading-6 text-[var(--ink)] placeholder:text-[var(--ink-faint)] overflow-hidden"
                  />
                  <button
                    type="button"
                    onClick={() => removeFootnote(fn.id)}
                    title="Remove footnote"
                    className="no-print opacity-0 group-hover:opacity-100 text-[var(--ink-muted)] hover:text-[#b84032] p-1 transition-opacity cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* ====================================================================
            ACADEMIC REFERENCES PANEL (Drag & Drop -> Auto-renumbers [۱], [۲]!)
            Visible in Article Mode OR whenever references exist.
            ==================================================================== */}
        {(docMode === 'article' || references.length > 0) && (
          <section className="hiss-refs mt-12 pt-5 border-t border-[var(--border-strong)]" dir="rtl">
            <div className="flex items-center justify-between mb-3">
              <div className="hiss-refs-title !mb-0 flex items-center gap-2">
                منابع و مراجع
                <span className="text-[10px] font-normal text-[var(--ink-muted)]">
                  (با کشیدن و رها کردن، شماره داخل براکت‌ها [۱] در کل متن خودکار جابه‌جا می‌شود)
                </span>
              </div>
              <button
                type="button"
                onClick={onRequestAddReference}
                className="no-print inline-flex items-center gap-1 rounded-lg bg-[var(--surface-subtle)] hover:bg-[var(--surface-hover)] px-2.5 py-1 text-[11px] font-bold text-[var(--ink)] cursor-pointer"
              >
                <Plus className="w-3 h-3 text-[var(--accent)]" />
                افزودن منبع
              </button>
            </div>

            <ReferenceImport count={references.length} append={entries=>onChange(nodes,footnotes,[
              ...references,...entries.map(text=>({id:makeNodeId('ref'),text}))
            ])}/>
            {references.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[var(--border-strong)] py-5 text-center text-xs text-[var(--ink-muted)]">
                هنوز منبعی اضافه نشده است. در متن روی جای دلخواه کلیک کنید و دکمه «منبع» را بزنید.
              </div>
            ) : (
              <div className="space-y-1.5">
                {references.map((item, idx) => (
                  <div
                    key={item.id}
                    draggable
                    onDragStart={() => setDragRefIdx(idx)}
                    onDragOver={(e) => {
                      e.preventDefault();
                      if (overRefIdx !== idx) setOverRefIdx(idx);
                    }}
                    onDragLeave={() => {
                      if (overRefIdx === idx) setOverRefIdx(null);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (dragRefIdx !== null) reorderReferences(dragRefIdx, idx);
                      setDragRefIdx(null);
                      setOverRefIdx(null);
                    }}
                    onDragEnd={() => {
                      setDragRefIdx(null);
                      setOverRefIdx(null);
                    }}
                    className={`group flex items-start gap-2 rounded-xl border px-2.5 py-2 transition-all ${
                      overRefIdx === idx && dragRefIdx !== idx
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                        : dragRefIdx === idx
                        ? 'opacity-45 border-[var(--border-strong)] bg-[var(--surface-subtle)]'
                        : 'border-transparent hover:border-[var(--border)] hover:bg-[var(--surface-subtle)]'
                    }`}
                  >
                    <button
                      type="button"
                      title="بکشید تا جابه‌جا شود"
                      className="no-print mt-1 cursor-grab active:cursor-grabbing text-[var(--ink-muted)] hover:text-[var(--ink)] shrink-0"
                    >
                      <GripVertical className="w-4 h-4" />
                    </button>

                    <span className="mt-0.5 font-bold text-xs text-[var(--accent)] shrink-0 min-w-[2.1rem]">
                      [{toPersianDigits(idx + 1)}]
                    </span>

                    <textarea
                      ref={(el) => {
                        if (el) refInputRefs.current.set(item.id, el);
                        else refInputRefs.current.delete(item.id);
                      }}
                      rows={1}
                      dir="auto"
                      value={item.text}
                      onChange={(e) =>
                        onChange(
                          nodes,
                          footnotes,
                          references.map((r) => (r.id === item.id ? { ...r, text: e.target.value } : r)),
                        )
                      }
                      onInput={(e) => {
                        const t = e.currentTarget;
                        t.style.height = 'auto';
                        t.style.height = `${t.scrollHeight}px`;
                      }}
                      className="flex-1 bg-transparent outline-none resize-none text-[13px] leading-6 text-[var(--ink)] overflow-hidden"
                    />

                    <div className="no-print flex items-center gap-0.5 opacity-85 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => reorderReferences(idx, idx - 1)}
                        title="بالا بردن"
                        className="p-0.5 text-[var(--ink-muted)] hover:text-[var(--ink)] disabled:opacity-30 cursor-pointer"
                      >
                        <ChevronUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === references.length - 1}
                        onClick={() => reorderReferences(idx, idx + 1)}
                        title="پایین بردن"
                        className="p-0.5 text-[var(--ink-muted)] hover:text-[var(--ink)] disabled:opacity-30 cursor-pointer"
                      >
                        <ChevronDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeReference(item.id)}
                        title="حذف منبع"
                        className="p-0.5 text-[var(--ink-muted)] hover:text-[#b84032] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </div>
    );
  },
);
RichBlockEditor.displayName = 'RichBlockEditor';
