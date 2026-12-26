import { test, expect, describe } from 'vitest';
import { polishPersianText, countWords, findPolishDiffRanges } from '../src/lib/persianPolish';
import { docStructureToMarkdown } from '../src/lib/docModel';
import { parseDocumentBlocks, renderMarkdownToHtml, stripMarkdownForCopy } from '../src/lib/markdown';
import { exportDocToDocx } from '../src/lib/docxExport';
const samples = [
  'https://example.org/123',
  'a123@example.org',
  '10.1234/ABC.45',
  '[@ref_123]',
  '[^fn_456]',
  'P(A|B)',
  '`a123`',
  '$x=123$',
  '\\begin{a}a12\\end{a}',
  'a1_b@sub.example.org',
  'https://x.org/3?q=8',
  '[@ref_7]',
  String.fromCharCode(96).repeat(3) + '\nconst n = 123;\n' + String.fromCharCode(96).repeat(3),
];
for (const digitStyle of ['fa', 'en', 'keep'] as const)
  describe(digitStyle, () => {
    test.each([...samples, samples.join(' ')])('protected %s', (s) =>
      expect(polishPersianText(s, { digitStyle }).text).toBe(s),
    );
    test.each([
      'مي روم',
      'کتاب ها',
      'سلام  دنیا',
      'متن...',
      '12.35',
      '«سلام»',
      'گفت و گو',
      '۱۲۳',
      'متن متن',
      'كلاس',
      'من می‌نویسم.',
    ])('stable %s', (s) => {
      const run = (x: string) => polishPersianText(x, { digitStyle }).text;
      expect(run(run(s))).toBe(run(s));
    });
  });
test('round trip', () => {
  const table = {
    style: 'latex' as const,
    caption: 'الف',
    headers: ['X', 'Y'],
    rows: [['P(A|B)', 'x\\y\n2']],
    aligns: ['left', 'center'] as ('left' | 'center')[],
  };
  const md = docStructureToMarkdown(
    [
      { type: 'table', id: 'a', table },
      { type: 'image', id: 'b', caption: '[1]', src: 'hiss-img:img_a' },
    ],
    [],
  );
  expect(parseDocumentBlocks(md).blocks).toMatchObject([{ table }, { caption: '[1]' }]);
});
test('no remote images', () =>
  expect(renderMarkdownToHtml('![caption](https://example.org/x.png)')).not.toContain('<img'));

test('Persian spelling and repeated word report', () => {
  const report = polishPersianText('مي روم  کتاب ها... کتاب کتاب');
  expect(report.text).toContain('می‌روم');
  expect(report.text).toContain('کتاب‌ها');
  expect(report.text).toContain('…');
  expect(report.repeatedWords).toContain('کتاب');
  expect(report.totalChanges).toBeGreaterThan(0);
});

test('A01 Persian root exceptions stay intact and clean text reports zero changes', () => {
  const exceptions = 'میز میوه میدان دختر پدر مادر کامپیوتر رها تنها انتها';
  expect(polishPersianText(exceptions, { digitStyle: 'keep' }).text).toBe(exceptions);
  const clean = 'لطفاً کتاب‌ها را با دقت می‌خوانم و برنامه‌نویسی می‌کنم.';
  const rep = polishPersianText(clean, { digitStyle: 'fa' });
  expect(rep.text).toBe(clean);
  expect(rep.totalChanges).toBe(0);
});

test('A01 polish across all document fields keeps IDs, formulas and reports real diffs', () => {
  const fields = {
    title: 'عنوان 12 با "نقل"',
    body: 'متن مي شود 10.1234/ABC.9 و $x=12$',
    quote: 'لطفا توجه كنید , به https://example.org/45',
    caption: 'شکل 3 برای کتاب ها',
    cell: 'مقدار 25 در `code_9`',
    ref: 'Author 2024 https://doi.org/10.5555/test',
    fn: 'توضیح پاورقی 7 با «متن» و [^fn_1]',
  };
  for (const digitStyle of ['fa', 'en', 'keep'] as const) {
    const bodyRes = polishPersianText(fields.body, { digitStyle });
    expect(bodyRes.text).toContain('10.1234/ABC.9');
    expect(bodyRes.text).toContain('$x=12$');
    expect(bodyRes.text).toContain('می‌شود');
    expect(polishPersianText(fields.cell, { digitStyle }).text).toContain('`code_9`');
    expect(polishPersianText(fields.quote, { digitStyle }).text).toContain('https://example.org/45');
    expect(polishPersianText(fields.fn, { digitStyle }).text).toContain('[^fn_1]');
    expect(bodyRes.totalChanges > 0).toBe(bodyRes.text !== fields.body);
  }
});

test('inline selection font spans polish safely, render XSS-free, strip cleanly, and export to DOCX', async () => {
  const raw = 'شروع {{font:btitr}}مي شود{{/font}} و **{{font:amiri}}متن{{/font}}**';
  const polished = polishPersianText(raw, { digitStyle: 'fa' });
  expect(polished.text).toContain('{{font:btitr}}می‌شود{{/font}}');
  expect(polished.text).toContain('{{font:amiri}}متن{{/font}}');

  const html = renderMarkdownToHtml(polished.text);
  expect(html).toContain('class="hiss-font-span"');
  expect(html).toContain('B Titr');
  expect(html).toContain('Amiri');

  const xss = renderMarkdownToHtml('{{font:evil" onclick="x}}<script>alert(1)</script>{{/font}}');
  expect(xss).not.toContain('onclick="x"');
  expect(xss).not.toContain('<script>');

  expect(stripMarkdownForCopy(polished.text)).not.toContain('{{font:');
  expect(stripMarkdownForCopy(polished.text)).not.toContain('{{/font}}');
  expect(countWords(polished.text)).toBe(countWords('شروع می‌شود و متن'));

  const docx = await exportDocToDocx(
    {
      id: 'f1',
      title: 'تست فونت',
      content: polished.text,
      pinned: false,
      wordGoal: 100,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
    'vazirmatn',
  );
  expect(await docx.slice(0, 2).text()).toBe('PK');
});

test('findPolishDiffRanges highlights only changed words cleanly', () => {
  const before = 'لطفا دقت کنید که کتاب ها خواناتر می شوند.';
  const after = polishPersianText(before, { digitStyle: 'fa' }).text;
  const ranges = findPolishDiffRanges(before, after);
  const highlighted = ranges.map(([s, e]) => after.slice(s, e));
  expect(highlighted).toContain('لطفاً');
  expect(highlighted).toContain('کتاب‌ها');
  expect(highlighted.some((h) => h.includes('می‌شوند'))).toBe(true);
  expect(highlighted.some((h) => h.includes('دقت'))).toBe(false);
});

test('elongated میییی prefix receives ZWNJ cleanly and stays idempotent', () => {
  const once = polishPersianText('میییی خوام و نمییی برم', { digitStyle: 'fa' });
  expect(once.text).toBe('میییی‌خوام و نمییی‌برم');
  expect(once.halfSpaces).toBe(2);
  expect(polishPersianText(once.text, { digitStyle: 'fa' }).totalChanges).toBe(0);
});

test('stripMarkdownForCopy removes bold, italic, code, font markers, and footnote syntax for Telegram paste', () => {
  const md = 'این **متن مهم** و *مورب* با `کد` و {{font:btitr}}فونت{{/font}} است[^1].\n\n[^1]: توضیح';
  const clean = stripMarkdownForCopy(md);
  expect(clean).not.toContain('**');
  expect(clean).not.toContain('*');
  expect(clean).not.toContain('`');
  expect(clean).not.toContain('{{font:');
  expect(clean).not.toContain('[^1]');
  expect(clean).toContain('این متن مهم و مورب با کد و فونت است¹.');
  expect(clean).toContain('1. توضیح');
});
