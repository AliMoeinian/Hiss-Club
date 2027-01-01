import type { DigitStyle, PolishOptions, PolishReport } from '../types';

const ZWNJ = '\u200c';
const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

export function toPersianDigits(input: string | number): string {
  return String(input)
    .replace(/[0-9]/g, (d) => PERSIAN_DIGITS[Number(d)])
    .replace(/[٠-٩]/g, (d) => PERSIAN_DIGITS[ARABIC_DIGITS.indexOf(d)]);
}

export function toEnglishDigits(input: string): string {
  return input
    .replace(/[۰-۹]/g, (d) => String(PERSIAN_DIGITS.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String(ARABIC_DIGITS.indexOf(d)));
}

// Root nouns beginning with می/نمی that must NOT receive ZWNJ
const MI_EXCEPTIONS = new Set([
  'میز', 'میزها', 'میزبان', 'میزبانی', 'میزان', 'میوه', 'میدان', 'میراث',
  'میل', 'میلاد', 'میلادی', 'میلیون', 'میلیارد', 'میلیاردر', 'میلی', 'میلیمتر',
  'میکروفون', 'میکروفن', 'میکروب', 'میکروسکوپ', 'میکرو', 'مین', 'مینا', 'مینیمال',
  'میش', 'میخ', 'میخک', 'میله', 'میعاد', 'میترا', 'میثاق', 'میمون', 'میم',
  'میهمانی', 'میهمان', 'میانگین', 'میان', 'میانه', 'میانبر', 'میگرن', 'میکس',
  'میدانی', 'می‌گرن', 'میزانپلاژ', 'میثاقی', 'میراثی', 'مینو', 'میله‌ای',
  'نمید', 'نمیر', 'نمیش', 'نمین', 'نمیخ',
]);

// Words ending in ها that are NOT plurals
const HA_EXCEPTIONS = new Set([
  'رها', 'بها', 'تنها', 'انتها', 'مبها', 'دها', 'نها', 'فها', 'اشتها', 'منت‌ها',
  'منتها', 'اجتها', 'تها', 'کها', 'مها', 'گها', 'درها', 'رها', 'نها', 'پها',
]);

// Words ending in تر/ترین that are NOT comparatives
const TAR_EXCEPTIONS = new Set([
  'دختر', 'پدر', 'مادر', 'دفتر', 'دکتر', 'کبوتر', 'موتور', 'بستر', 'خطر', 'سفر',
  'عطر', 'مقر', 'شتر', 'تئاتر', 'لیتر', 'متر', 'سانتیمتر', 'کیلومتر', 'میلیمتر',
  'کامپیوتر', 'مانیتور', 'پرینتر', 'روتر', 'سرور', 'دیتاسنتر', 'فیلتر', 'کنترل',
  'پوستر', 'بخشتر', 'اختر', 'گوهر', 'چتر', 'مستر', 'اسکاتر', 'هکتور', 'سنتر',
]);

// Curated Persian academic, editorial, and everyday compound corrections
const COMPOUND_RULES: Array<[RegExp, string]> = [
  [/گفت\s+و\s+گو(ها|یی|ی)?/g, `گفت${ZWNJ}وگو$1`],
  [/جست\s+و\s+جو(ها|یی|گر)?/g, `جست${ZWNJ}وجو$1`],
  [/شست\s+و\s+شو/g, `شست${ZWNJ}وشو`],
  [/رفت\s+و\s+آمد/g, `رفت${ZWNJ}وآمد`],
  [/برنامه\s+نویسی/g, `برنامه${ZWNJ}نویسی`],
  [/برنامه\s+نویس(ان|ها)?/g, `برنامه${ZWNJ}نویس$1`],
  [/برنامه\s+ریزی/g, `برنامه${ZWNJ}ریزی`],
  [/کتاب\s+خوانی/g, `کتاب${ZWNJ}خوانی`],
  [/کتاب\s+خانه(ها|ای)?/g, `کتابخانه$1`],
  [/یاد\s+داشت(ها|های)?/g, `یادداشت$1`],
  [/نرم\s+افزار(ها|ی)?/g, `نرم${ZWNJ}افزار$1`],
  [/سخت\s+افزار(ها|ی)?/g, `سخت${ZWNJ}افزار$1`],
  [/وب\s+سایت(ها|های)?/g, `وب${ZWNJ}سایت$1`],
  [/وب\s+لاگ/g, `وبلاگ`],
  [/دانش\s+آموز(ان|ها)?/g, `دانش${ZWNJ}آموز$1`],
  [/دانش\s+جو(یان|ها)?/g, `دانشجو$1`],
  [/دانش\s+گاه(ها|ی)?/g, `دانشگاه$1`],
  [/پژوهش\s+گر(ان)?/g, `پژوهشگر$1`],
  [/توسعه\s+دهنده(ها|گان)?/g, `توسعه${ZWNJ}دهنده$1`],
  [/روان\s+شناسی/g, `روان${ZWNJ}شناسی`],
  [/جامعه\s+شناسی/g, `جامعه${ZWNJ}شناسی`],
  [/زبان\s+شناسی/g, `زبان${ZWNJ}شناسی`],
  [/خود\s+شناسی/g, `خودشناسی`],
  [/میان\s+رشته\s*ای/g, `میان${ZWNJ}رشته${ZWNJ}ای`],
  [/پشت\s+سر\s+هم/g, `پشت${ZWNJ}سرهم`],
  [/به\s+عنوان/g, `به${ZWNJ}عنوان`],
  [/به\s+طور\s+کلی/g, `به${ZWNJ}طور کلی`],
  [/به\s+طور/g, `به${ZWNJ}طور`],
  [/به\s+ویژه/g, `به${ZWNJ}ویژه`],
  [/به\s+مراتب/g, `به${ZWNJ}مراتب`],
  [/به\s+وسیله/g, `به${ZWNJ}وسیله`],
  [/به\s+عبارت/g, `به${ZWNJ}عبارت`],
  [/به\s+تازگی/g, `به${ZWNJ}تازگی`],
  [/به\s+زودی/g, `به${ZWNJ}زودی`],
  [/به\s+راحتی/g, `به${ZWNJ}راحتی`],
  [/به\s+خوبی/g, `به${ZWNJ}خوبی`],
  [/به\s+سادگی/g, `به${ZWNJ}سادگی`],
  [/به\s+سرعت/g, `به${ZWNJ}سرعت`],
  [/به\s+شدت/g, `به${ZWNJ}شدت`],
  [/به\s+ندرت/g, `به${ZWNJ}ندرت`],
  [/به\s+نظر/g, `به${ZWNJ}نظر`],
  [/به\s+همراه/g, `به${ZWNJ}همراه`],
  [/به\s+دنبال/g, `به${ZWNJ}دنبال`],
  [/به\s+صورت/g, `به${ZWNJ}صورت`],
  [/به\s+دلیل/g, `به${ZWNJ}دلیل`],
  [/به\s+جای/g, `به${ZWNJ}جای`],
  [/به\s+سمت/g, `به${ZWNJ}سمت`],
  [/به\s+هر\s*حال/g, `به${ZWNJ}هرحال`],
  [/در\s+حالی\s*که/g, `درحالی${ZWNJ}که`],
  [/در\s+نتیجه/g, `درنتیجه`],
  [/بنابر\s+این/g, `بنابراین`],
  [/از\s+این\s+رو/g, `ازاین${ZWNJ}رو`],
  [/همان\s+طور/g, `همان${ZWNJ}طور`],
  [/همان\s+گونه/g, `همان${ZWNJ}گونه`],
  [/این\s+گونه/g, `این${ZWNJ}گونه`],
  [/آن\s+گونه/g, `آن${ZWNJ}گونه`],
  [/این\s+که/g, `این${ZWNJ}که`],
  [/آن\s+که/g, `آن${ZWNJ}که`],
  [/چنان\s+که/g, `چنان${ZWNJ}که`],
  [/چه\s+طور/g, `چه${ZWNJ}طور`],
  [/همه\s+چیز/g, `همه${ZWNJ}چیز`],
  [/همه\s+کس/g, `همه${ZWNJ}کس`],
  [/هیچ\s+کس/g, `هیچ${ZWNJ}کس`],
  [/هیچ\s+چیز/g, `هیچ${ZWNJ}چیز`],
  [/هیچ\s+گاه/g, `هیچ${ZWNJ}گاه`],
  [/هیچ\s+کدام/g, `هیچ${ZWNJ}کدام`],
  [/بی\s+تردید/g, `بی${ZWNJ}تردید`],
  [/بی\s+دلیل/g, `بی${ZWNJ}دلیل`],
  [/بی\s+نهایت/g, `بی${ZWNJ}نهایت`],
  [/بی\s+وقفه/g, `بی${ZWNJ}وقفه`],
  [/بی\s+شک/g, `بی${ZWNJ}شک`],
  [/بی\s+نظیر/g, `بی${ZWNJ}نظیر`],
  [/غیر\s+دولتی/g, `غیر${ZWNJ}دولتی`],
  [/غیر\s+ممکن/g, `غیرممکن`],
  [/غیر\s+ضروری/g, `غیرضروری`],
  [/غیر\s+مستقیم/g, `غیرمستقیم`],
  [/خوش\s+آمد(ید|ی)?/g, `خوش${ZWNJ}آمد$1`],
  [/آن\s+ها/g, `آن${ZWNJ}ها`],
  [/این\s+ها/g, `این${ZWNJ}ها`],
  [/نیم\s+فاصله/g, `نیم${ZWNJ}فاصله`],
  [/تمام\s+صفحه/g, `تمام${ZWNJ}صفحه`],
  [/دست\s+کم/g, `دست${ZWNJ}کم`],
  [/پس\s+زمینه/g, `پس${ZWNJ}زمینه`],
  [/پیش\s+نویس/g, `پیش${ZWNJ}نویس`],
  [/پیش\s+نمایش/g, `پیش${ZWNJ}نمایش`],
  [/روز\s+مره/g, `روزمره`],
  [/سوء\s+تفاهم/g, `سوءتفاهم`],
  [/سوء\s+استفاده/g, `سوءاستفاده`],
  [/فی\s+المثل/g, `فی${ZWNJ}المثل`],
];

// Common words missing Tanween (تنوین نصب)
const TANWEEN_WORDS = [
  'لطفا', 'مثلا', 'کاملا', 'دقیقا', 'واقعا', 'حتما', 'تقریبا', 'اصلا', 'معمولا',
  'خصوصا', 'مخصوصا', 'احتمالا', 'قطعا', 'نهایتا', 'عموما', 'اصولا', 'غالبا',
  'نسبتا', 'ظاهرا', 'اخیرا', 'صرفا', 'طبیعتا', 'عمدا', 'مجددا', 'موقتا',
  'تدریجا', 'شدیدا', 'سابقا', 'مکررا', 'مستقیما', 'لزوما', 'اجبارا', 'تصادفا',
  'الزاما', 'مطلقا', 'اساسا', 'ذاتا', 'منحصرا', 'متاسفانه',
];

const TANWEEN_FIX: Record<string, string> = {
  متاسفانه: 'متأسفانه',
};
for (const w of TANWEEN_WORDS) {
  if (!TANWEEN_FIX[w]) {
    TANWEEN_FIX[w] = w + '\u064B'; // add Fathatan (ً)
  }
}

// Protect code blocks, links, footnote markers, images, and table delimiters from mutation
// Strictly O(N) linear scanner — immune to ReDoS on adversarial pasted inputs.
function protectSegments(text: string): { masked: string; restore: (s: string) => string } {
  const tokens: string[] = [];
  const len = text.length;
  // Find maximum consecutive \uE000 run in one linear pass so sentinel never collides.
  let maxRun = 0;
  let curRun = 0;
  for (let k = 0; k < len; k++) {
    if (text.charCodeAt(k) === 0xe000) {
      if (++curRun > maxRun) maxRun = curRun;
    } else {
      curRun = 0;
    }
  }
  const start = '\uE000'.repeat(maxRun + 1);
  const noClose = new Set<string>();
  const missOnLine = new Map<string, number>();

  const findMulti = (needle: string, from: number): number => {
    if (noClose.has(needle)) return -1;
    const idx = text.indexOf(needle, from);
    if (idx < 0) noClose.add(needle);
    return idx;
  };
  const findSameLine = (needle: string, from: number, lineEnd: number): number => {
    if (noClose.has(needle) || missOnLine.get(needle) === lineEnd) return -1;
    const idx = text.indexOf(needle, from);
    if (idx < 0) {
      noClose.add(needle);
      return -1;
    }
    if (idx >= lineEnd) {
      missOnLine.set(needle, lineEnd);
      return -1;
    }
    return idx;
  };
  const emit = (value: string): string => {
    const index = tokens.push(value) - 1;
    return start + index.toString(16).replace(/\d/g, (n) => String.fromCharCode(71 + Number(n))) + '\uE001';
  };
  const isEmailLocal = (c: number) =>
    (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95 || c === 46 || c === 43 || c === 45;
  const isWs = (c: number) => c === 32 || c === 9 || c === 10 || c === 13;

  const out: string[] = [];
  let plainStart = 0;
  let i = 0;
  let lineEnd = text.indexOf('\n');
  if (lineEnd < 0) lineEnd = len;

  const take = (end: number) => {
    if (i > plainStart) out.push(text.slice(plainStart, i));
    out.push(emit(text.slice(i, end)));
    i = end;
    plainStart = end;
    while (lineEnd < i) {
      const nextNl = text.indexOf('\n', i);
      lineEnd = nextNl < 0 ? len : nextNl;
    }
  };

  while (i < len) {
    const ch = text[i];
    if (ch === '\n') {
      i++;
      const nextNl = text.indexOf('\n', i);
      lineEnd = nextNl < 0 ? len : nextNl;
      continue;
    }

    if (ch === '`') {
      if (text.startsWith('```', i)) {
        const close = findMulti('```', i + 3);
        if (close >= 0) {
          take(close + 3);
          continue;
        }
      } else {
        const close = findSameLine('`', i + 1, lineEnd);
        if (close > i + 1) {
          take(close + 1);
          continue;
        }
      }
      i++;
      continue;
    }

    if (ch === '\\') {
      if (text.startsWith('\\begin{', i)) {
        const envEnd = findSameLine('}', i + 7, lineEnd);
        if (envEnd > i + 7 && envEnd - (i + 7) <= 32) {
          const endTag = '\\end{' + text.slice(i + 7, envEnd) + '}';
          const close = findMulti(endTag, envEnd + 1);
          if (close >= 0) {
            take(close + endTag.length);
            continue;
          }
        }
      } else if (text.startsWith('\\(', i)) {
        const close = findMulti('\\)', i + 2);
        if (close >= 0) {
          take(close + 2);
          continue;
        }
      } else if (text.startsWith('\\[', i)) {
        const close = findMulti('\\]', i + 2);
        if (close >= 0) {
          take(close + 2);
          continue;
        }
      }
      i++;
      continue;
    }

    if (ch === ':' && text.startsWith(':::table-latex', i)) {
      const close = findMulti(':::', i + 14);
      if (close >= 0) {
        take(close + 3);
        continue;
      }
      i += 14;
      continue;
    }

    if (ch === '!' && text[i + 1] === '[') {
      const sep = findSameLine('](', i + 2, lineEnd);
      if (sep >= 0) {
        const close = findSameLine(')', sep + 2, lineEnd);
        if (close > sep + 2) {
          take(close + 1);
          continue;
        }
      }
      i += 2;
      continue;
    }

    if (ch === '[' && (text[i + 1] === '^' || text[i + 1] === '@')) {
      const close = findSameLine(']', i + 2, lineEnd);
      if (close > i + 2) {
        take(close + 1);
        continue;
      }
      i += 2;
      continue;
    }

    if (ch === '{' && text[i + 1] === '{') {
      const slice = text.slice(i, i + 40);
      const fm = /^(?:\{\{\/font\}\}|\{\{font:[\w-]{1,24}\}\})/.exec(slice);
      if (fm) {
        take(i + fm[0].length);
        continue;
      }
      i += 2;
      continue;
    }

    if (ch === '$') {
      if (text[i + 1] === '$') {
        const close = findMulti('$$', i + 2);
        if (close > i + 2) {
          take(close + 2);
          continue;
        }
        i += 2;
        continue;
      }
      const close = findSameLine('$', i + 1, lineEnd);
      if (close > i + 1) {
        take(close + 1);
        continue;
      }
      i++;
      continue;
    }

    if ((ch === 'h' || ch === 'H') && /^https?:\/\/\S/i.test(text.slice(i, i + 9))) {
      let end = i + 8;
      while (end < len && !isWs(text.charCodeAt(end))) end++;
      take(end);
      continue;
    }

    if (ch === '1' && text.startsWith('10.', i)) {
      const dm = /^10\.\d{4,9}\/[^\s]+/.exec(text.slice(i, Math.min(len, i + 256)));
      if (dm) {
        take(i + dm[0].length);
        continue;
      }
    }

    const code = text.charCodeAt(i);
    if (isEmailLocal(code) && (i === 0 || !isEmailLocal(text.charCodeAt(i - 1)))) {
      const atIdx = findSameLine('@', i + 1, lineEnd);
      if (atIdx > i && atIdx - i <= 64) {
        const em = /^[\w.+-]{1,64}@[\w.-]{1,255}\.[a-z]{2,}/i.exec(
          text.slice(i, Math.min(len, atIdx + 270)),
        );
        if (em) {
          take(i + em[0].length);
          continue;
        }
      }
    }

    i++;
  }

  if (plainStart < len) out.push(text.slice(plainStart));
  const masked = out.join('');

  return {
    masked,
    restore(value: string) {
      if (tokens.length === 0) return value;
      const parts: string[] = [];
      let cursor = 0;
      let index = 0;
      while (cursor < value.length) {
        const hit = value.indexOf(start, cursor);
        if (hit < 0) break;
        const end = value.indexOf('\uE001', hit + start.length);
        if (end < 0) return text;
        const key = value.slice(hit + start.length, end);
        if (!/^[a-fG-P]+$/.test(key)) return text;
        const id = parseInt(key.replace(/[G-P]/g, (c) => String(c.charCodeAt(0) - 71)), 16);
        if (id !== index++) return text;
        parts.push(value.slice(cursor, hit), tokens[id] ?? '');
        cursor = end + 1;
      }
      if (index !== tokens.length) return text;
      parts.push(value.slice(cursor));
      return parts.join('');
    },
  };
}

export const DEFAULT_POLISH_OPTIONS: PolishOptions = {
  fixArabicChars: true,
  fixHalfSpaces: true,
  fixTanween: true,
  fixPunctuation: true,
  fixQuotes: true,
  fixEllipsis: true,
  fixSpaces: true,
  fixLineWraps: false,
  digitStyle: 'fa',
};

export function findRepeatedWords(text: string): string[] {
  const words = text
    .replace(/\{\{\/?font(?::[\w-]+)?\}\}/g, '')
    .replace(/[#>*_`~|\-\[\]().,،؛؟!:«»"]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);
  const found: string[] = [];
  const seen = new Set<string>();
  for (let i = 1; i < words.length; i++) {
    if (words[i] === words[i - 1] && !seen.has(words[i])) {
      seen.add(words[i]);
      found.push(words[i]);
    }
  }
  return found.slice(0, 8);
}

export function polishPersianText(
  input: string,
  opts: Partial<PolishOptions> = {},
): PolishReport {
  const cfg: PolishOptions = { ...DEFAULT_POLISH_OPTIONS, ...opts };
  let arabicChars = 0;
  let halfSpaces = 0;
  let tanween = 0;
  let punctuation = 0;
  let quotes = 0;
  let ellipsis = 0;
  let spaces = 0;
  let lineWraps = 0;
  let digits = 0;

  const { masked, restore } = protectSegments(input);
  let text = masked;

  // 1. Arabic characters & kashida normalization
  if (cfg.fixArabicChars) {
    text = text.replace(/[يكىة]/g, (ch) => {
      arabicChars++;
      if (ch === 'ي' || ch === 'ى') return 'ی';
      if (ch === 'ك') return 'ک';
      if (ch === 'ة') return 'ه';
      return ch;
    });
    text = text.replace(/ـ+/g, () => {
      arabicChars++;
      return '';
    });
  }

  // 2. Fix broken PDF/Telegram mid-sentence line wraps (when enabled)
  if (cfg.fixLineWraps) {
    text = text.replace(
      /([^\n.؟!:؛])\n([^\n#\->*\d۰-۹|\[])/g,
      (m, prev, next) => {
        if (/\uE001$/.test(prev) || /^\uE000/.test(next)) return m;
        lineWraps++;
        return `${prev} ${next}`;
      },
    );
  }

  // 3. Digit normalization
  if (cfg.digitStyle === 'fa') {
    text = text.replace(/[0-9٠-٩]/g, (d) => {
      digits++;
      return toPersianDigits(d);
    });
  } else if (cfg.digitStyle === 'en') {
    text = text.replace(/[۰-۹٠-٩]/g, (d) => {
      digits++;
      return toEnglishDigits(d);
    });
  }

  // 4. Tanween & Hamza common words
  if (cfg.fixTanween) {
    const tanPattern = new RegExp(
      `(^|[\\s«(\\uE001])(${Object.keys(TANWEEN_FIX).join('|')})(?=[\\s.,،؛؟!:)»\\uE000]|$)`,
      'g',
    );
    text = text.replace(tanPattern, (_, pre, word) => {
      tanween++;
      return `${pre}${TANWEEN_FIX[word]}`;
    });
  }

  // 5. Smart Persian ZWNJ (نیم‌فاصله)
  if (cfg.fixHalfSpaces) {
    // Spaced می / نمی prefixes (also supports elongated expressive forms like «میییی خوام» → «میییی‌خوام»)
    text = text.replace(
      /(^|[\s«(\uE001])(ن?می+)\s+([آابپتثجچحخدذرزژسشصضطظعغفقکگلمنوهی]{2,})/g,
      (_, pre, pfx, word) => {
        halfSpaces++;
        return `${pre}${pfx}${ZWNJ}${word}`;
      },
    );

    // Joined common می / نمی verbs
    const commonVerbs =
      /^(ن?می)(شو|شد|شود|شوم|شوی|شویم|شوید|شوند|کن|کند|کنم|کنی|کنیم|کنید|کنند|رو|رود|روم|روی|رویم|روید|روند|دار|دارد|دارم|داری|داریم|دارید|دارند|باش|باشد|باشم|باشی|باشیم|باشید|باشند|بین|بیند|بینم|بینی|بینیم|بینید|بینند|گوی|گوید|گویم|گویی|گوییم|گویید|گویند|خواه|خواهد|خواهم|خواهی|خواهیم|خواهید|خواهند|توان|تواند|توانم|توانی|توانیم|توانید|توانند|ده|دهد|دهم|دهی|دهیم|دهید|دهند|گیر|گیرد|گیرم|گیری|گیریم|گیرید|گیرند|آی|آید|آیم|آیی|آییم|آیید|آیند|نویس|نویسد|نویسم|نویسی|نویسیم|نویسید|نویسند|خوان|خواند|خوانم|خوانی|خوانیم|خوانید|خوانند|فهم|فهمد|فهمم|فهمی|فهمیم|فهمید|فهمند|زن|زند|زنم|زنی|زنیم|زنید|زنند|بر|برد|برم|بری|بریم|برید|برند|خر|خرد|خرم|خری|خریم|خرید|خرند|مان|ماند|مانم|مانی|مانیم|مانید|مانند|رس|رسد|رسم|رسی|رسیم|رسید|رسند|ساز|سازد|سازم|سازی|سازیم|سازید|سازند|یافت|کرد|رفت|گفت|دید|داد|شد|بود|داشت|توانست|خواست|خواند|نوشت|آورد|گذاشت|گرفت|انداخت|فروخت|نشست|خوابید|پرسید|شنید|پرداخت)/;

    text = text.replace(/([آابپتثجچحخدذرزژسشصضطظعغفقکگلمنوهی]{4,})/g, (word) => {
      if (MI_EXCEPTIONS.has(word) || word.includes(ZWNJ)) return word;
      const m = word.match(commonVerbs);
      if (m && word.length >= m[1].length + 2) {
        halfSpaces++;
        return `${m[1]}${ZWNJ}${word.slice(m[1].length)}`;
      }
      return word;
    });

    // Spaced plural suffixes
    text = text.replace(
      /([آابپتثجچحخدذرزژسشصضطظعغفقکگلمنوهی]+)\s+(ها(?:ی|یی|یم|یت|یش|یمان|یتان|یشان|مان|تان|شان|ست)?)(?=[\s.,،؛؟!:)»\uE000]|$)/g,
      (_, stem, suf) => {
        halfSpaces++;
        return `${stem}${ZWNJ}${suf}`;
      },
    );

    // Joined plural suffixes
    text = text.replace(
      /([آابپتثجچحخدذرزژسشصضطظعغفقکگلمنوهی]{3,})(ها(?:ی|یی|یم|یت|یش|یمان|یتان|یشان|مان|تان|شان|ست)?)(?=[\s.,،؛؟!:)»\uE000]|$)/g,
      (m, stem, suf) => {
        const full = stem + suf;
        if (HA_EXCEPTIONS.has(full) || stem.endsWith(ZWNJ)) return m;
        if (/(?:انها|ینها|ات|ا|و)$/.test(stem) && stem.length <= 3) return m;
        halfSpaces++;
        return `${stem}${ZWNJ}${suf}`;
      },
    );

    // Spaced تر / ترین
    text = text.replace(
      /([آابپتثجچحخدذرزژسشصضطظعغفقکگلمنوهی]{2,})\s+(تر(?:ین)?)(?=[\s.,،؛؟!:)»\uE000]|$)/g,
      (m, stem, suf) => {
        if (TAR_EXCEPTIONS.has(stem + suf)) return m;
        halfSpaces++;
        return `${stem}${ZWNJ}${suf}`;
      },
    );

    // ه-ending indefinite/possessive/verb suffixes
    text = text.replace(
      /([آابپتثجچحخدذرزژسشصضطظعغفقکگلمنوهی]+ه)\s+(ای|ام|ات|اش|ایم|اید|اند)(?=[\s.,،؛؟!:)»\uE000]|$)/g,
      (_, stem, suf) => {
        halfSpaces++;
        return `${stem}${ZWNJ}${suf}`;
      },
    );

    // Curated compounds
    for (const [regex, replacement] of COMPOUND_RULES) {
      text = text.replace(regex, (...args) => {
        halfSpaces++;
        return replacement.replace(/\$(\d)/g, (_, n) => args[Number(n)] ?? '');
      });
    }
  }

  // 6. Ellipsis (...) → (…)
  if (cfg.fixEllipsis) {
    text = text.replace(/\.{3,}/g, () => {
      ellipsis++;
      return '…';
    });
  }

  // 7. Persian Guillemets: "..." / “...” → «...»
  if (cfg.fixQuotes) {
    text = text.replace(/"([^"\n]{1,300})"/g, (_, inner) => {
      quotes++;
      return `«${inner.trim()}»`;
    });
    text = text.replace(/“([^”\n]{1,300})”/g, (_, inner) => {
      quotes++;
      return `«${inner.trim()}»`;
    });
  }

  // 8. Punctuation normalization
  if (cfg.fixPunctuation) {
    text = text.replace(/([آابپتثجچحخدذرزژسشصضطظعغفقکگلمنوهی۰-۹])\s*,\s*/g, (_, a) => {
      punctuation++;
      return `${a}، `;
    });
    text = text.replace(/([آابپتثجچحخدذرزژسشصضطظعغفقکگلمنوهی۰-۹])\s*;/g, (_, a) => {
      punctuation++;
      return `${a}؛`;
    });
    text = text.replace(/([آابپتثجچحخدذرزژسشصضطظعغفقکگلمنوهی۰-۹])\s*\?(?=\s|$|\n|»)/g, (_, a) => {
      punctuation++;
      return `${a}؟`;
    });
    text = text.replace(/[ \t]+([،.؛؟!:»])/g, (_, p) => {
      punctuation++;
      return p;
    });
    text = text.replace(/([«(])[ \t]+/g, (_, p) => {
      punctuation++;
      return p;
    });
    text = text.replace(/([،؛؟!])([^\s\n»).,،؛؟!0-9۰-۹])/g, (_, p, next) => {
      punctuation++;
      return `${p} ${next}`;
    });
  }

  // 9. Extra spaces & blank lines
  if (cfg.fixSpaces) {
    text = text.replace(/[ \t]{2,}/g, () => {
      spaces++;
      return ' ';
    });
    text = text.replace(/[ \t]+\n/g, '\n');
    text = text.replace(/\n{3,}/g, () => {
      spaces++;
      return '\n\n';
    });
  }

  const final = restore(text);
  const repeatedWords = findRepeatedWords(final);
  return {
    text: final,
    arabicChars,
    halfSpaces,
    tanween,
    punctuation,
    quotes,
    ellipsis,
    spaces,
    lineWraps,
    digits,
    repeatedWords,
    totalChanges:
      arabicChars + halfSpaces + tanween + punctuation + quotes + ellipsis + spaces + lineWraps + digits,
  };
}

export function countWords(text: string): number {
  const cleaned = text
    .replace(/\{\{\/?font(?::[\w-]+)?\}\}/g, '')
    .replace(/!\[[^\]]*\]\([^)]+\)/g, ' ')
    .replace(/\[\^[^\]]+\]:?/g, ' ')
    .replace(/[#>*_`~|\-\[\]()]/g, ' ')
    .trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).filter(Boolean).length;
}

export function estimateReadingMinutes(wordCount: number): number {
  if (wordCount === 0) return 0;
  return Math.max(1, Math.ceil(wordCount / 200));
}

export function formatDigitStyle(val: number | string, style: DigitStyle): string {
  if (style === 'en') return toEnglishDigits(String(val));
  return toPersianDigits(val);
}

/**
 * Lightweight live typography lint count (Arabic chars, tanween, ZWNJ, punctuation, quotes)
 */
export function detectQuickIssues(text: string): number {
  if (!text.trim()) return 0;
  const dry = polishPersianText(text, { digitStyle: 'keep' });
  return dry.totalChanges + dry.repeatedWords.length;
}

/**
 * Compute plain-text character ranges [start, end] in `after` that changed from `before`.
 * Uses a bounded lookahead token scan so multi-word merges (e.g. "می شود" -> "می‌شود")
 * highlight cleanly at O(N) cost without hanging on long documents.
 */
export function findPolishDiffRanges(before: string, after: string): Array<[number, number]> {
  const stripVisible = (s: string) =>
    s
      .replace(/\{\{\/?font(?::[\w-]+)?\}\}/g, '')
      .replace(/\[\^[^\]]+\]/g, '')
      .replace(/\[@[^\]]+\]/g, '')
      .replace(/\*\*|\*/g, '');
  const a = stripVisible(before);
  const b = stripVisible(after);
  if (a === b || !b) return [];
  if (b.length > 20000) {
    let s = 0;
    while (s < a.length && s < b.length && a[s] === b[s]) s++;
    let ea = a.length;
    let eb = b.length;
    while (ea > s && eb > s && a[ea - 1] === b[eb - 1]) {
      ea--;
      eb--;
    }
    return eb > s ? [[s, eb]] : [];
  }
  const tokenize = (str: string) => {
    const out: Array<{ text: string; start: number; end: number }> = [];
    const re = /\S+/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(str)) !== null) out.push({ text: m[0], start: m.index, end: m.index + m[0].length });
    return out;
  };
  const ta = tokenize(a);
  const tb = tokenize(b);
  const ranges: Array<[number, number]> = [];
  let i = 0;
  let j = 0;
  const lookahead = 6;
  while (j < tb.length) {
    if (i < ta.length && ta[i].text === tb[j].text) {
      i++;
      j++;
      continue;
    }
    // Try bounded re-sync
    let foundI = -1;
    let foundJ = -1;
    for (let d = 1; d <= lookahead && foundI === -1; d++) {
      for (let di = 0; di <= d; di++) {
        const dj = d - di;
        if (i + di < ta.length && j + dj < tb.length && ta[i + di].text === tb[j + dj].text) {
          foundI = i + di;
          foundJ = j + dj;
          break;
        }
      }
    }
    if (foundI === -1) {
      ranges.push([tb[j].start, tb[j].end]);
      if (i < ta.length) i++;
      j++;
      continue;
    }
    if (foundJ > j) {
      ranges.push([tb[j].start, tb[foundJ - 1].end]);
    }
    i = foundI;
    j = foundJ;
  }
  return ranges;
}
