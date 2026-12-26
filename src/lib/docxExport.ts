import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  ImageRun,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import type { FontFamilyId, WritingDoc } from '../types';
import { getFontOption, isFontFamilyId } from './fonts';
import {
  dataUrlToUint8Array,
  extractImageIdsFromMarkdown,
  getImagesMap,
} from './imageStore';
import { parseDocumentBlocks, type FootnoteItem } from './markdown';
import { toPersianDigits } from './persianPolish';

function mapAlign(a: 'right' | 'center' | 'left') {
  if (a === 'center') return AlignmentType.CENTER;
  if (a === 'left') return AlignmentType.LEFT;
  return AlignmentType.RIGHT;
}

function buildTextRuns(
  raw: string,
  fontName: string,
  sizeHalfPt: number,
  fnMap: Map<string, FootnoteItem>,
  baseOpts: { bold?: boolean; italics?: boolean; color?: string } = {},
): TextRun[] {
  // Split on inline font spans {{font:id}}...{{/font}}, bold **...**, italic *...*, inline code `...`, and footnote [^key]
  const tokenRe = /(\{\{font:[\w-]+\}\}[\s\S]*?\{\{\/font\}\}|\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[\^[^\]]+\])/g;
  const parts = raw.split(tokenRe);
  const runs: TextRun[] = [];

  for (const part of parts) {
    if (!part) continue;

    const fontMatch = part.match(/^\{\{font:([\w-]+)\}\}([\s\S]*?)\{\{\/font\}\}$/);
    if (fontMatch && isFontFamilyId(fontMatch[1])) {
      const spanFont = getFontOption(fontMatch[1]).docxName;
      runs.push(...buildTextRuns(fontMatch[2], spanFont, sizeHalfPt, fnMap, baseOpts));
      continue;
    }

    const fnMatch = part.match(/^\[\^([^\]]+)\]$/);
    if (fnMatch) {
      const fn = fnMap.get(fnMatch[1].trim());
      // STRICT rule: Persian superscript digit inside body text!
      runs.push(
        new TextRun({
          text: fn ? fn.faNumber : toPersianDigits(fnMatch[1]),
          superScript: true,
          font: { ascii: fontName, hAnsi: fontName, cs: fontName },
          size: Math.max(14, sizeHalfPt - 4),
          color: 'B85D32',
          rightToLeft: true,
        }),
      );
      continue;
    }

    if (part.startsWith('**') && part.endsWith('**')) {
      runs.push(...buildTextRuns(part.slice(2, -2), fontName, sizeHalfPt, fnMap, { ...baseOpts, bold: true }));
      continue;
    }

    if (part.startsWith('*') && part.endsWith('*')) {
      runs.push(...buildTextRuns(part.slice(1, -1), fontName, sizeHalfPt, fnMap, { ...baseOpts, italics: true, color: baseOpts.color || '4A453E' }));
      continue;
    }

    if (part.startsWith('`') && part.endsWith('`')) {
      runs.push(
        new TextRun({
          text: part.slice(1, -1),
          font: { ascii: 'Consolas', hAnsi: 'Consolas', cs: fontName },
          size: sizeHalfPt - 2,
          shading: { fill: 'F2EFE9' },
          rightToLeft: false,
        }),
      );
      continue;
    }

    runs.push(
      new TextRun({
        text: part,
        bold: baseOpts.bold,
        italics: baseOpts.italics,
        font: { ascii: fontName, hAnsi: fontName, cs: fontName },
        size: sizeHalfPt,
        color: baseOpts.color || '1E1A16',
        rightToLeft: true,
      }),
    );
  }

  return runs;
}

/**
 * Generates a real RTL-native Microsoft Word (`.docx`) file entirely inside the browser.
 * Preserves selected Persian font, embedded images + captions, Persian body footnote refs
 * with English numbers in the footnotes list, and both normal & LaTeX-booktabs tables!
 */
export async function exportDocToDocx(doc: WritingDoc, fontId: FontFamilyId): Promise<Blob> {
  const font = getFontOption(fontId);
  const fontName = font.docxName;
  const imgIds = extractImageIdsFromMarkdown(doc.content);
  const imagesMap = await getImagesMap(imgIds);
  const { blocks, footnotes, references } = parseDocumentBlocks(doc.content);
  const fnMap = new Map<string, FootnoteItem>(footnotes.map((f) => [f.key, f]));

  const children: Array<Paragraph | Table> = [];
  const numberedSections = doc.docMode === 'article';
  let sec1 = 0;
  let sec2 = 0;
  let sec3 = 0;

  // Title
  if (doc.title.trim()) {
    children.push(
      new Paragraph({
        heading: HeadingLevel.TITLE,
        alignment: AlignmentType.RIGHT,
        bidirectional: true,
        spacing: { after: 280 },
        border: {
          bottom: { style: BorderStyle.SINGLE, size: 6, color: 'D4CFC4', space: 10 },
        },
        children: [
          new TextRun({
            text: doc.title.trim(),
            bold: true,
            font: { ascii: fontName, hAnsi: fontName, cs: fontName },
            size: 38, // 19pt
            color: '1E1A16',
            rightToLeft: true,
          }),
        ],
      }),
    );
  }

  for (const b of blocks) {
    if (b.type === 'heading') {
      const size = b.level === 1 ? 32 : b.level === 2 ? 26 : 23;
      const heading =
        b.level === 1
          ? HeadingLevel.HEADING_1
          : b.level === 2
          ? HeadingLevel.HEADING_2
          : HeadingLevel.HEADING_3;
      let secPrefix = '';
      if (numberedSections) {
        if (b.level === 1) {
          sec1++;
          sec2 = 0;
          sec3 = 0;
          secPrefix = `${toPersianDigits(sec1)} `;
        } else if (b.level === 2) {
          if (sec1 === 0) sec1 = 1;
          sec2++;
          sec3 = 0;
          secPrefix = `${toPersianDigits(sec1)}.${toPersianDigits(sec2)} `;
        } else {
          if (sec1 === 0) sec1 = 1;
          if (sec2 === 0) sec2 = 1;
          sec3++;
          secPrefix = `${toPersianDigits(sec1)}.${toPersianDigits(sec2)}.${toPersianDigits(sec3)} `;
        }
      }
      children.push(
        new Paragraph({
          heading,
          bidirectional: true,
          alignment: AlignmentType.RIGHT,
          spacing: { before: 260, after: 120 },
          children: [
            ...(secPrefix
              ? [
                  new TextRun({
                    text: secPrefix,
                    bold: true,
                    font: { ascii: fontName, hAnsi: fontName, cs: fontName },
                    size,
                    color: 'B85D32',
                    rightToLeft: false,
                  }),
                ]
              : []),
            ...buildTextRuns(b.text, fontName, size, fnMap, { bold: true }),
          ],
        }),
      );
    } else if (b.type === 'paragraph') {
      children.push(
        new Paragraph({
          bidirectional: true,
          alignment: AlignmentType.JUSTIFIED,
          spacing: { after: 160, line: 340 },
          children: buildTextRuns(b.lines.join('\n'), fontName, 23, fnMap),
        }),
      );
    } else if (b.type === 'blockquote') {
      children.push(
        new Paragraph({
          bidirectional: true,
          alignment: AlignmentType.RIGHT,
          indent: { right: 420 },
          spacing: { before: 140, after: 180, line: 320 },
          border: {
            right: { style: BorderStyle.SINGLE, size: 16, color: 'B85D32', space: 12 },
          },
          children: buildTextRuns(b.text, fontName, 22, fnMap, { color: '5C564D' }),
        }),
      );
    } else if (b.type === 'hr') {
      children.push(
        new Paragraph({
          spacing: { before: 200, after: 200 },
          border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: 'CBC4B8' } },
          children: [],
        }),
      );
    } else if (b.type === 'list') {
      const items = b.nestedItems || b.items.map((t) => ({ text: t, level: 0 as const, ordered: b.ordered }));
      const counters = [0, 0, 0];
      items.forEach((it) => {
        // Reset deeper counters
        for (let k = it.level + 1; k < 3; k++) counters[k] = 0;
        counters[it.level]++;
        let prefix = '';
        if (it.ordered) {
          prefix =
            it.level === 0
              ? `${toPersianDigits(counters[0])}. `
              : it.level === 1
              ? `${counters[1]}. `
              : `${String.fromCharCode(96 + ((counters[2] - 1) % 26) + 1)}) `;
        } else {
          prefix = it.level === 0 ? '● ' : it.level === 1 ? '○ ' : '▪ ';
        }
        const rightIndent = 320 + it.level * 380;
        children.push(
          new Paragraph({
            bidirectional: true,
            alignment: AlignmentType.RIGHT,
            indent: { right: rightIndent },
            spacing: { after: 75, line: 320 },
            children: buildTextRuns(prefix + it.text, fontName, 23, fnMap),
          }),
        );
      });
    } else if (b.type === 'image') {
      const captionPara = b.caption
        ? new Paragraph({
            bidirectional: true,
            alignment: AlignmentType.CENTER,
            spacing: b.captionPosition === 'top' ? { before: 180, after: 80 } : { before: 60, after: 200 },
            children: buildTextRuns(
              `**شکل ${toPersianDigits(b.figureNum)}:** ${b.caption}`,
              fontName,
              19,
              fnMap,
              { color: '5C564D' },
            ),
          })
        : null;

      if (captionPara && b.captionPosition === 'top') {
        children.push(captionPara);
      }

      if (b.src.startsWith('hiss-img:')) {
        const id = b.src.slice('hiss-img:'.length);
        const stored = imagesMap[id];
        if(!stored)throw Error('تصویر سند در دسترس نیست.')
        if (stored) {
          const maxW = 500;
          const ratio = Math.min(1,maxW/stored.width,680/stored.height);
          const targetW = Math.round(stored.width * ratio);
          const targetH = Math.round(stored.height * ratio);
          const imgType = stored.mime.includes('png') ? 'png' : 'jpg';
          children.push(
            new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: { before: b.captionPosition === 'top' ? 60 : 180, after: 80 },
              children: [
                new ImageRun({
                  type: imgType,
                  data: dataUrlToUint8Array(stored.dataUrl),
                  transformation: { width: targetW, height: targetH },
                }),
              ],
            }),
          );
        }
      }

      if (captionPara && b.captionPosition !== 'top') {
        children.push(captionPara);
      }
    } else if (b.type === 'table') {
      const { table, tableNum } = b;
      const isLatex = table.style === 'latex';

      const tableCaptionPara = table.caption
        ? new Paragraph({
            bidirectional: true,
            alignment: AlignmentType.CENTER,
            spacing:
              table.captionPosition === 'bottom'
                ? { before: 80, after: 180 }
                : { before: 180, after: 80 },
            children: buildTextRuns(
              `**جدول ${toPersianDigits(tableNum)}:** ${table.caption}`,
              fontName,
              20,
              fnMap,
              { color: '4A453E' },
            ),
          })
        : null;

      if (tableCaptionPara && table.captionPosition !== 'bottom') {
        children.push(tableCaptionPara);
      }

      const noBorder = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
      const thinBorder = { style: BorderStyle.SINGLE, size: 4, color: '9E9A92' };
      const ruleMid = { style: BorderStyle.SINGLE, size: 8, color: '1E1A16' };
      const ruleHeavy = { style: BorderStyle.SINGLE, size: 14, color: '1E1A16' };

      const isEditorial = table.style === 'editorial';
      const headerRow = new TableRow({
        tableHeader: true,
        children: table.headers.map(
          (h, idx) =>
            new TableCell({
              shading: isEditorial
                ? { fill: '1E1A16' }
                : isLatex || table.style === 'minimal'
                ? undefined
                : { fill: 'F2EFE9' },
              borders: isLatex
                ? { top: ruleHeavy, bottom: ruleMid, left: noBorder, right: noBorder }
                : table.style === 'minimal' || table.style === 'zebra' || isEditorial
                ? { top: noBorder, bottom: ruleMid, left: noBorder, right: noBorder }
                : { top: thinBorder, bottom: ruleMid, left: thinBorder, right: thinBorder },
              margins: { top: 90, bottom: 90, left: 120, right: 120 },
              children: [
                new Paragraph({
                  bidirectional: true,
                  alignment: mapAlign(table.aligns[idx] || 'right'),
                  children: buildTextRuns(h, fontName, 21, fnMap, {
                    bold: true,
                    color: isEditorial ? 'FFFFFF' : '1E1A16',
                  }),
                }),
              ],
            }),
        ),
      });

      const dataRows = table.rows.map(
        (r, rIdx) =>
          new TableRow({
            children: table.headers.map((_, idx) => {
              const isLast = rIdx === table.rows.length - 1;
              const rawVal = (r[idx] || '').trim();
              const cellColor = rawVal === '✓' ? '2F6653' : rawVal === '✗' ? 'B84032' : '1E1A16';
              return new TableCell({
                shading:
                  table.style === 'zebra' && rIdx % 2 === 1 ? { fill: 'F5F2EC' } : undefined,
                borders: isLatex
                  ? {
                      top: noBorder,
                      bottom: isLast ? ruleHeavy : noBorder,
                      left: noBorder,
                      right: noBorder,
                    }
                  : { top: thinBorder, bottom: thinBorder, left: thinBorder, right: thinBorder },
                margins: { top: 75, bottom: 75, left: 120, right: 120 },
                children: [
                  new Paragraph({
                    bidirectional: true,
                    alignment:
                      rawVal === '✓' || rawVal === '✗'
                        ? AlignmentType.CENTER
                        : mapAlign(table.aligns[idx] || 'right'),
                    children: buildTextRuns(r[idx] || '', fontName, 20, fnMap, {
                      bold: rawVal === '✓' || rawVal === '✗',
                      color: cellColor,
                    }),
                  }),
                ],
              });
            }),
          }),
      );

      const sumCells = (table as typeof table & { _computedSummary?: string[] })._computedSummary;
      const summaryRows =
        sumCells && sumCells.some(Boolean)
          ? [
              new TableRow({
                children: table.headers.map((_, idx) =>
                  new TableCell({
                    shading: { fill: 'F2EFE9' },
                    borders: { top: ruleMid, bottom: ruleHeavy, left: noBorder, right: noBorder },
                    margins: { top: 80, bottom: 80, left: 120, right: 120 },
                    children: [
                      new Paragraph({
                        bidirectional: true,
                        alignment: mapAlign(table.aligns[idx] || 'right'),
                        children: buildTextRuns(sumCells[idx] || '', fontName, 20, fnMap, {
                          bold: true,
                        }),
                      }),
                    ],
                  }),
                ),
              }),
            ]
          : [];

      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          visuallyRightToLeft: true,
          rows: [headerRow, ...dataRows, ...summaryRows],
        }),
      );

      if (tableCaptionPara && table.captionPosition === 'bottom') {
        children.push(tableCaptionPara);
      } else {
        children.push(new Paragraph({ spacing: { after: 180 }, children: [] }));
      }
    }
  }

  // Footnotes section at bottom — STRICTLY LEFT-ALIGNED English digits: 1. X / 2. x / 3. ...
  if (footnotes.length > 0) {
    children.push(
      new Paragraph({
        spacing: { before: 320, after: 100 },
        border: { top: { style: BorderStyle.SINGLE, size: 6, color: '8F8A7F', space: 8 } },
        bidirectional: false,
        alignment: AlignmentType.LEFT,
        children: [
          new TextRun({
            text: 'Footnotes',
            bold: true,
            font: { ascii: 'Calibri', hAnsi: 'Calibri', cs: fontName },
            size: 18,
            color: '5C564D',
            rightToLeft: false,
          }),
        ],
      }),
    );

    for (const fn of footnotes) {
      children.push(
        new Paragraph({
          bidirectional: false,
          alignment: AlignmentType.LEFT,
          spacing: { after: 70, line: 280 },
          children: [
            new TextRun({
              text: `${fn.enNumber}. `,
              bold: true,
              font: { ascii: 'Calibri', hAnsi: 'Calibri', cs: fontName },
              size: 18,
              color: '1E1A16',
              rightToLeft: false,
            }),
            ...buildTextRuns(fn.text, fontName, 18, fnMap, { color: '4A453E' }),
          ],
        }),
      );
    }
  }

  // Academic References section (matches exact drag-drop order!)
  if (references.length > 0) {
    children.push(
      new Paragraph({
        spacing: { before: 320, after: 120 },
        border: { top: { style: BorderStyle.SINGLE, size: 8, color: '5C564D', space: 8 } },
        bidirectional: true,
        alignment: AlignmentType.RIGHT,
        children: [
          new TextRun({
            text: 'منابع و مراجع',
            bold: true,
            font: { ascii: fontName, hAnsi: fontName, cs: fontName },
            size: 24,
            color: '1E1A16',
            rightToLeft: true,
          }),
        ],
      }),
    );

    for (const ref of references) {
      children.push(
        new Paragraph({
          bidirectional: true,
          alignment: AlignmentType.RIGHT,
          spacing: { after: 90, line: 300 },
          children: [
            new TextRun({
              text: `[${ref.faNum}] `,
              bold: true,
              font: { ascii: fontName, hAnsi: fontName, cs: fontName },
              size: 20,
              color: 'B85D32',
              rightToLeft: true,
            }),
            new TextRun({
              text: ref.text,
              font: { ascii: fontName, hAnsi: fontName, cs: fontName },
              size: 20,
              color: '1E1A16',
              rightToLeft: !/^[A-Za-z]/.test(ref.text.trim()),
            }),
          ],
        }),
      );
    }
  }

  const wordDoc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: { width: 11906, height: 16838 }, // A4
            margin: { top: 1200, bottom: 1200, left: 1150, right: 1150 },
          },
        },
        children,
      },
    ],
  });

  return Packer.toBlob(wordDoc);
}
