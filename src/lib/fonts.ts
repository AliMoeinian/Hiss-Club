import type { FontFamilyId } from '../types';

export interface FontOption {
  id: FontFamilyId;
  labelFa: string;
  subtitleFa: string;
  cssFamily: string;
  docxName: string;
  lineHeightBoost?: number;
}

export const PERSIAN_FONTS: FontOption[] = [
  {
    id: 'bnazanin',
    labelFa: 'B Nazanin · بی‌نازنین',
    subtitleFa: 'رسمی و کلاسیک',
    cssFamily: '"B Nazanin", "BNazanin", "B Lotus", "Markazi Text", serif',
    docxName: 'B Nazanin',
    lineHeightBoost: 0.08,
  },
  {
    id: 'bzar',
    labelFa: 'B Zar · بی‌زر',
    subtitleFa: 'کتابی و خوانا',
    cssFamily: '"B Zar", "BZar", "Amiri", "Noto Naskh Arabic", serif',
    docxName: 'B Zar',
    lineHeightBoost: 0.08,
  },
  {
    id: 'vazirmatn',
    labelFa: 'Vazir · وزیرمتن',
    subtitleFa: 'مدرن و تمیز',
    cssFamily: '"Vazirmatn", system-ui, sans-serif',
    docxName: 'Vazirmatn',
  },
  {
    id: 'btitr',
    labelFa: 'B Titr · بی‌تیتر',
    subtitleFa: 'محکم و تیترساز',
    cssFamily: '"B Titr", "BTitrBold", "Lalezar", "Vazirmatn", sans-serif',
    docxName: 'B Titr',
  },
  {
    id: 'noto-naskh',
    labelFa: 'نسخ نوتو',
    subtitleFa: 'پژوهشی و دقیق',
    cssFamily: '"Noto Naskh Arabic", "Markazi Text", serif',
    docxName: 'Noto Naskh Arabic',
    lineHeightBoost: 0.06,
  },
  {
    id: 'amiri',
    labelFa: 'امیری',
    subtitleFa: 'ادبی و سنتی',
    cssFamily: '"Amiri", "Noto Naskh Arabic", serif',
    docxName: 'Amiri',
    lineHeightBoost: 0.14,
  },
  {
    id: 'markazi',
    labelFa: 'مرکزی',
    subtitleFa: 'دانشگاهی',
    cssFamily: '"Markazi Text", "B Nazanin", serif',
    docxName: 'Markazi Text',
    lineHeightBoost: 0.05,
  },
  {
    id: 'harmattan',
    labelFa: 'هارماتان',
    subtitleFa: 'گرد و صمیمی',
    cssFamily: '"Harmattan", "Vazirmatn", sans-serif',
    docxName: 'Harmattan',
    lineHeightBoost: 0.08,
  },
  {
    id: 'reem-kufi',
    labelFa: 'کوفی مدرن',
    subtitleFa: 'هندسی و خاص',
    cssFamily: '"Reem Kufi", "Vazirmatn", sans-serif',
    docxName: 'Reem Kufi',
  },
];

export function getFontOption(id: FontFamilyId): FontOption {
  return PERSIAN_FONTS.find((f) => f.id === id) || PERSIAN_FONTS[2];
}

const FONT_ID_SET = new Set<string>(PERSIAN_FONTS.map((f) => f.id));

export function isFontFamilyId(value: string): value is FontFamilyId {
  return FONT_ID_SET.has(value);
}

export function stripFontMarkers(text: string): string {
  return text.replace(/\{\{\/?font(?::[\w-]+)?\}\}/g, '');
}

/**
 * Strictly O(N) non-backtracking splitter for `{{font:id}}...{{/font}}` spans.
 * Prevents quadratic regex backtracking on repeated unclosed `{{font:...}}` markers.
 */
export function splitFontSpans(
  input: string,
): Array<{ kind: 'text'; text: string } | { kind: 'font'; fontId: FontFamilyId; text: string }> {
  const out: Array<{ kind: 'text'; text: string } | { kind: 'font'; fontId: FontFamilyId; text: string }> = [];
  const openToken = '{{font:';
  const closeToken = '{{/font}}';
  let pos = 0;
  let plainStart = 0;
  let noMoreClose = false;

  while (pos < input.length) {
    const start = input.indexOf(openToken, pos);
    if (start < 0) break;
    const idEnd = input.indexOf('}}', start + openToken.length);
    if (idEnd < 0) break;
    const candidateId = input.slice(start + openToken.length, idEnd);
    if (isFontFamilyId(candidateId) && !noMoreClose) {
      const close = input.indexOf(closeToken, idEnd + 2);
      if (close < 0) {
        noMoreClose = true;
      } else {
        if (start > plainStart) out.push({ kind: 'text', text: input.slice(plainStart, start) });
        out.push({ kind: 'font', fontId: candidateId, text: input.slice(idEnd + 2, close) });
        pos = close + closeToken.length;
        plainStart = pos;
        continue;
      }
    }
    pos = start + openToken.length;
  }

  if (plainStart < input.length) out.push({ kind: 'text', text: input.slice(plainStart) });
  return out;
}
