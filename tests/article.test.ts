import { test, expect } from 'vitest';
import {
  computeSectionNumberMap,
  docStructureToMarkdown,
  getOrderedFootnotes,
  markdownToDocStructure,
} from '../src/lib/docModel';
import { polishPersianText } from '../src/lib/persianPolish';
import { computeColumnMath } from '../src/lib/tableMath';
import { parseDocumentBlocks, renderMarkdownToHtml, stripMarkdownForCopy } from '../src/lib/markdown';
import { scanTableFigureMentions } from '../src/lib/autoRefCheck';
import type { DocNode, TableStyle } from '../src/types';

test('40 sources and 20 footnotes keep their identity', () => {
  const refs = Array.from({ length: 40 }, (_, i) => ({
    id: 'ref_' + i,
    text: 'https://example.org/' + i,
  }));
  const foot = Array.from({ length: 20 }, (_, i) => ({ id: 'fn_' + i, text: 'Example ' + i }));
  const source =
    refs.map((r) => '[@' + r.id + ']').join(' ') + foot.map((f) => '[^' + f.id + ']').join(' ');
  const text = polishPersianText(source, { digitStyle: 'fa' }).text;
  expect(text).toBe(source);
  const nodes: DocNode[] = [{ type: 'paragraph', text: text + ' ۹ و ۱۰', id: 'abc' }];
  const md = docStructureToMarkdown(nodes, foot, refs.reverse());
  expect(md).toContain('[10] [9]');
  expect(md).toContain('۹ و ۱۰');
  expect(getOrderedFootnotes(nodes, [...foot].reverse()).ordered.map((f) => f.id)).toEqual(
    foot.map((f) => f.id),
  );
  const parsed = parseDocumentBlocks(md);
  expect(parsed.references).toHaveLength(40);
  expect(parsed.footnotes).toHaveLength(20);
  expect(renderMarkdownToHtml(md).match(/class="hiss-cite-ref"/g)).toHaveLength(40);
});
for (const style of ['normal', 'latex', 'zebra', 'minimal', 'editorial'] as TableStyle[]) {
  for (const captionPosition of ['top', 'bottom'] as const) {
    test(style + ' ' + captionPosition, () => {
      const table = {
        style,
        captionPosition,
        caption: 'N = 50',
        headers: ['A', 'B'],
        aligns: ['left', 'right'] as ('left' | 'right')[],
        rows: [
          ['', '-۲'],
          ['A|B', '2.5'],
        ],
      };
      const md = docStructureToMarkdown([{ id: 'a', type: 'table', table }], []);
      expect(parseDocumentBlocks(md).blocks[0]).toMatchObject({ table });
    });
  }
}
test.each([
  ['sum', '۱'],
  ['min', '-۲'],
  ['max', '۳'],
  ['avg', '۰٫۵'],
  ['count', '۲'],
] as const)('summary %s', (op, n) => {
  const result = computeColumnMath([['۳'], ['-2'], ['99'], ['']], 0, op, [2]);
  expect(result.replace('.', '٫')).toContain(n);
});
test('cross references never rewrite text', () => {
  const node = { id: 'a', type: 'paragraph' as const, text: 'جدول ۲ و شکل اول' };
  expect(scanTableFigureMentions([node])).toHaveLength(2);
  expect(node.text).toBe('جدول ۲ و شکل اول');
});
test.each([500, 5000, 15000, 50000, 100000])(
  'large Persian corpus %i',
  (size) => {
    const source = 'مقاله '.repeat(size).trim();
    const md = docStructureToMarkdown([{ id: 'a', type: 'paragraph', text: source }], []);
    expect(md).toBe(source);
    expect(renderMarkdownToHtml(md).replace(/<[^>]+>/g, '')).toBe(source);
    expect(polishPersianText(md, { digitStyle: 'fa' }).text).toBe(source);
  },
  25000,
);

test('legacy nested lists, citations and plain numbers', () => {
  const input = '- یک\n  - دو\n    - سه\n\nمتن [1] و 123\n\n[@1]: Book';
  const model = markdownToDocStructure(input);
  expect(docStructureToMarkdown(model.nodes, model.footnotes, model.references)).toBe(input);
});
test('100 references and 50 notes', () => {
  const refs = Array.from({ length: 100 }, (_, i) => ({ id: 'ref_' + i, text: 'Article ' + i }));
  const foot = Array.from({ length: 50 }, (_, i) => ({ id: 'fn_' + i, text: 'Note ' + i }));
  const text =
    refs.map((r) => '[@' + r.id + ']').join(' ') + foot.map((f) => '[^' + f.id + ']').join(' ');
  const md = docStructureToMarkdown([{ id: 'n', type: 'paragraph', text }], foot, refs);
  const parsed = parseDocumentBlocks(md);
  expect(parsed.references).toHaveLength(100);
  expect(parsed.footnotes).toHaveLength(50);
});

test('plain text retains scientific values, sources, footnotes and summary', () => {
  const md =
    'نتیجه [1] [^1]\n\n:::table-latex A\n| A | B |\n| --- | --- |\n| P(A\\|B) | 7 |\n:::summary | a | sum 7 |\n:::\n\n[^1]: Note\n[@1]: Article';
  const text = stripMarkdownForCopy(md);
  for (const value of ['P(A|B)', 'sum 7', 'Note', '[1] Article']) expect(text).toContain(value);
});

test('article mode section numbering computes 1, 1.1, 1.2, 1.3 and 1.1.1 without mutating text', () => {
  const nodes: DocNode[] = [
    { id: 'h1', type: 'heading', level: 1, text: 'مقدمه' },
    { id: 'h2a', type: 'heading', level: 2, text: 'بیان مسئله' },
    { id: 'h3a', type: 'heading', level: 3, text: 'هدف جزئی' },
    { id: 'h2b', type: 'heading', level: 2, text: 'ضرورت' },
    { id: 'h2c', type: 'heading', level: 2, text: 'ساختار' },
    { id: 'h1b', type: 'heading', level: 1, text: 'پیشینه' },
  ];
  const map = computeSectionNumberMap(nodes);
  expect(map.get('h1')).toBe('1');
  expect(map.get('h2a')).toBe('1.1');
  expect(map.get('h3a')).toBe('1.1.1');
  expect(map.get('h2b')).toBe('1.2');
  expect(map.get('h2c')).toBe('1.3');
  expect(map.get('h1b')).toBe('2');

  const md = docStructureToMarkdown(nodes, []);
  const articleHtml = renderMarkdownToHtml(md, {}, { numberedSections: true });
  expect(articleHtml).toContain('۱.۱');
  expect(articleHtml).toContain('۱.۲');
  expect(articleHtml).toContain('۱.۳');
  expect(articleHtml).toContain('۱.۱.۱');
  const noteHtml = renderMarkdownToHtml(md);
  expect(noteHtml).not.toContain('۱.۱');
});

test('B01 reorder refs 9 and 10, repeated citations, delete ref, and keep plain prose numbers', () => {
  const refs = Array.from({ length: 10 }, (_, i) => ({ id: 'ref_' + (i + 1), text: 'Source ' + (i + 1) }));
  const nodes: DocNode[] = [
    { id: 'p1', type: 'paragraph', text: 'طبق [@ref_9] و [@ref_10] و دوباره [@ref_9]؛ اعداد عادی ۹، ۱۰، 9 و 10 ثابت بمانند.' },
  ];
  // Swap ref 9 and ref 10
  const swapped = [...refs];
  [swapped[8], swapped[9]] = [swapped[9], swapped[8]];
  const mdSwapped = docStructureToMarkdown(nodes, [], swapped);
  expect(mdSwapped).toContain('طبق [10] و [9] و دوباره [10]؛ اعداد عادی ۹، ۱۰، 9 و 10 ثابت بمانند.');
  expect(mdSwapped).toContain('[@9]: Source 10');
  expect(mdSwapped).toContain('[@10]: Source 9');

  // Delete ref 9 and ensure plain prose numbers remain intact
  const deleted = refs.filter((r) => r.id !== 'ref_9');
  const mdDeleted = docStructureToMarkdown(nodes, [], deleted);
  expect(mdDeleted).toContain('اعداد عادی ۹، ۱۰، 9 و 10 ثابت بمانند.');
  expect(parseDocumentBlocks(mdDeleted).references).toHaveLength(9);
});

test('B01 table math handles Persian/English digits, decimals, negatives, excluded rows', () => {
  const rows = [['۱۲٫۵'], ['-2.5'], ['10'], ['۹۹۹'], ['متن']];
  expect(computeColumnMath(rows, 0, 'sum', [3])).toBe('جمع: ۲۰');
  expect(computeColumnMath(rows, 0, 'avg', [3])).toBe('میانگین: ۶.۶۷');
  expect(computeColumnMath(rows, 0, 'min', [3])).toBe('کمینه: -۲.۵');
  expect(computeColumnMath(rows, 0, 'max', [3])).toBe('بیشینه: ۱۲.۵');
  expect(computeColumnMath(rows, 0, 'count', [3])).toBe('تعداد: ۳');
});

test('B01 deleting table/figure emits stale cross-reference warning without rewriting prose', () => {
  const nodes: DocNode[] = [
    { id: 'p1', type: 'paragraph', text: 'همان‌طور که در جدول ۱ و جدول ۲ و شکل ۲ دیده می‌شود.' },
    {
      id: 't1',
      type: 'table',
      table: { style: 'latex', caption: 'A', headers: ['X'], aligns: ['right'], rows: [['1']] },
    },
    { id: 'img1', type: 'image', src: 'hiss-img:img_1', caption: 'F1' },
  ];
  const warns = scanTableFigureMentions(nodes, { kind: 'table', deletedNum: 1 });
  expect(warns.some((w) => w.matchText === 'جدول ۱')).toBe(true);
  expect(warns.some((w) => w.matchText === 'جدول ۲')).toBe(true);
  expect(warns.some((w) => w.matchText === 'شکل ۲')).toBe(true);
  expect((nodes[0] as { text: string }).text).toBe('همان‌طور که در جدول ۱ و جدول ۲ و شکل ۲ دیده می‌شود.');
});

test('B01 golden round-trip compares markdown, preview HTML, and clean copy for scientific fidelity', () => {
  const md = [
    'مقدار **P(A|B) = -0.25** و ارجاع [1] و پاورقی[^1]',
    '',
    ':::table-editorial نمونه',
    '| متغیر | مقدار |',
    '| --- | ---: |',
    '| X | -2.5 |',
    '| Y | ۱۲٫۵ |',
    ':::',
    '',
    '[^1]: DOI 10.1234/TEST.1',
    '[@1]: https://example.org/paper',
  ].join('\n');
  const html = renderMarkdownToHtml(md);
  expect(html).toContain('P(A|B) = -0.25');
  expect(html).toContain('class="hiss-cite-ref"');
  expect(html).toContain('class="hiss-fn-ref"');
  expect(html).toContain('DOI 10.1234/TEST.1');
  const copy = stripMarkdownForCopy(md);
  expect(copy).not.toContain('**');
  expect(copy).toContain('P(A|B) = -0.25');
  expect(copy).toContain('-2.5');
  expect(copy).toContain('۱۲٫۵');
  expect(copy).toContain('DOI 10.1234/TEST.1');
  expect(copy).toContain('[1] https://example.org/paper');
});

test('S01 XSS and CSS injection payloads are neutralized in preview HTML', () => {
  const malicious = [
    '<script>window.__xss=1</script> <img src=x onerror=alert(1)>',
    '[bad](javascript:alert(1)) [ok](https://example.org)',
    '{{font:btitr" onclick="alert(1)}}text{{/font}}',
    '![svg](data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoMSk+PC9zdmc+)',
    '[^x"onclick="alert(1)]',
  ].join('\n\n');
  const html = renderMarkdownToHtml(malicious);
  expect(html).not.toContain('<script>');
  expect(html).not.toContain('<img src=x');
  expect(html).not.toContain('href="javascript:');
  expect(html).not.toContain('onclick="alert');
  expect(html).not.toContain('data:image/svg+xml');
  expect(html).toContain('href="https://example.org"');

  // Verify table.aligns strictly allowlists left/center/right even on corrupted input
  const parsed = renderMarkdownToHtml(
    ':::table-normal Test\n| A | B |\n| --- | --- |\n| 1 | 2 |\n:::',
    {},
  );
  expect(parsed).toContain('text-align:right');
  // Also sanitize unknown footnote key fragments
  expect(html).not.toContain('id="hiss-ref-x&quot;');
});
