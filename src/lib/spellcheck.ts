/**
 * HissClub Local Persian Spellcheck Engine (v0.7.0)
 *
 * Layer 1: Rules derived from mallahyari/ghalatyab (`rules/rules.json`, MIT)
 *          — Arabic letters, known misspellings, context neighbour pairs, and half-space rules.
 * Layer 2: Valid Persian frequency dictionary from roshan-research/hazm (MIT)
 *          — phonetic homophone skeleton matching (e.g. حزور -> حضور)
 *          — bounded Damerau-Levenshtein edit-distance-1 suggestions (ranked by frequency).
 * Layer 3: Optional colloquial-to-formal mapping (e.g. میخام -> می‌خواهم), OFF by default.
 *
 * 100% offline / same-origin, zero AI, zero telemetry. Preserves exact character offsets.
 */

const ZWNJ = '\u200c';
const PERSIAN_LETTERS_STR = 'آأإءا-غف-کگپچژۀی';
const MARKS_STR = '\u064b-\u0655\u0670';
const PERSIAN_WORD_RE = new RegExp(`[${PERSIAN_LETTERS_STR}][${PERSIAN_LETTERS_STR}${MARKS_STR}]*`, 'g');
const PERSIAN_CHAR_RE = new RegExp(`[${PERSIAN_LETTERS_STR}${MARKS_STR}]`);
const PERSIAN_ONLY_RE = new RegExp(`^[${PERSIAN_LETTERS_STR}]+$`);

export interface GhalatyabRules {
  loose: string[];
  after_mi: string[];
  after_mi_open?: string[];
  after: Record<string, string[]>;
  wrong: Record<string, string>;
  after_half: string[];
  mi_wrong: Record<string, string>;
  keep: Array<[string, string]>;
  near: Array<[string, string, string, string]>;
  half_near: Array<[string, string, string]>;
}

export interface SpellDict {
  v: number;
  words: string[]; // sorted descending by frequency (index === rank)
}

export type SpellIssueKind =
  | 'spelling'
  | 'phonetic'
  | 'typo'
  | 'halfspace'
  | 'arabic'
  | 'context'
  | 'informal';

export interface SpellIssue {
  id: string;
  blockId: string;
  blockLabel?: string;
  start: number;
  end: number;
  word: string;
  context?: string;
  suggestions: string[];
  kind: SpellIssueKind;
  label: string;
}

export interface SpellCheckOptions {
  blockLabel?: string;
  informalMode?: boolean;
  ignoredWords?: string[];
  maxIssuesPerBlock?: number;
}

export interface SpellEngine {
  checkBlock: (blockId: string, text: string, opts?: SpellCheckOptions) => SpellIssue[];
}

export const SPELL_KIND_LABELS: Record<SpellIssueKind, string> = {
  spelling: 'غلط املایی',
  phonetic: 'خطای هم‌آوا',
  typo: 'احتمال غلط تایپی',
  halfspace: 'فاصله / نیم‌فاصله',
  arabic: 'نویسه عربی',
  context: 'واژه نامتناسب در بافت',
  informal: 'محاوره‌ای',
};

// Curated colloquial -> formal Persian map (used ONLY when informalMode === true; skipped otherwise)
export const COLLOQUIAL_MAP: Record<string, string> = {
  میخام: 'می‌خواهم',
  میخوام: 'می‌خواهم',
  میخای: 'می‌خواهی',
  میخوای: 'می‌خواهی',
  میخاد: 'می‌خواهد',
  میخواد: 'می‌خواهد',
  میخایم: 'می‌خواهیم',
  میخوایم: 'می‌خواهیم',
  میخاید: 'می‌خواهید',
  میخواید: 'می‌خواهید',
  میخان: 'می‌خواهند',
  میخوان: 'می‌خواهند',
  نمیخام: 'نمی‌خواهم',
  نمیخوام: 'نمی‌خواهم',
  نمیدونم: 'نمی‌دانم',
  میدونم: 'می‌دانم',
  میدونی: 'می‌دانی',
  میدونه: 'می‌داند',
  نمیدونه: 'نمی‌داند',
  میشه: 'می‌شود',
  نمیشه: 'نمی‌شود',
  بشه: 'بشود',
  نشه: 'نشود',
  میشد: 'می‌شد',
  نمیشد: 'نمی‌شد',
  میاد: 'می‌آید',
  نمیاد: 'نمی‌آید',
  میام: 'می‌آیم',
  نمیام: 'نمی‌آیم',
  نمیایم: 'نمی‌آییم',
  میای: 'می‌آیی',
  بیاین: 'بیایید',
  میرم: 'می‌روم',
  نمرم: 'نمی‌روم',
  نمیرم: 'نمی‌روم',
  میری: 'می‌روی',
  میره: 'می‌رود',
  نمیره: 'نمی‌رود',
  میرن: 'می‌روند',
  میگم: 'می‌گویم',
  میگی: 'می‌گویی',
  میگه: 'می‌گوید',
  نمیگه: 'نمی‌گوید',
  میگن: 'می‌گویند',
  بگم: 'بگویم',
  بگه: 'بگوید',
  بگن: 'بگویند',
  میده: 'می‌دهد',
  میدم: 'می‌دهم',
  نمیده: 'نمی‌دهد',
  خونه: 'خانه',
  خونمون: 'خانه‌مان',
  اینا: 'این‌ها',
  اونا: 'آن‌ها',
  اون: 'آن',
  اونجا: 'آنجا',
  واسه: 'برای',
  واسم: 'برایم',
  واست: 'برایت',
  واسهٔ: 'برای',
  دیگه: 'دیگر',
  مگه: 'مگر',
  اگه: 'اگر',
  یه: 'یک',
  یکم: 'کمی',
  چطوره: 'چطور است',
  همینطور: 'همین‌طور',
  چیزه: 'چیز است',
  هیچی: 'هیچ‌چیز',
  دارم: 'دارم',
  داره: 'دارد',
  دارن: 'دارند',
  نداره: 'ندارد',
  ندارن: 'ندارند',
  نمیتونم: 'نمی‌توانم',
  میتونم: 'می‌توانم',
  نمیتونه: 'نمی‌تواند',
  میتونه: 'می‌تواند',
  نمیتونن: 'نمی‌توانند',
  میتونن: 'می‌توانند',
  میکنم: 'می‌کنم',
  میکنه: 'می‌کند',
  میکنن: 'می‌کنند',
  نمیکنه: 'نمی‌کند',
  بکنم: 'بکنم',
  بکنه: 'بکند',
  هستش: 'است',
  نیستش: 'نیست',
  بودش: 'بود',
  مهمه: 'مهم است',
  خوبه: 'خوب است',
  درسته: 'درست است',
  غلطه: 'غلط است',
  آره: 'بله',
  نمیذارم: 'نمی‌گذارم',
  میذارم: 'می‌گذارم',
  میذاره: 'می‌گذارد',
  بذار: 'بگذار',
  بذارم: 'بگذارم',
  بذاره: 'بگذارد',
  بگیرم: 'بگیرم',
  بخام: 'بخواهم',
  بخوام: 'بخواهم',
  بخاد: 'بخواهد',
  بخواد: 'بخواهد',
  نتونستم: 'نتوانستم',
  تونستم: 'توانستم',
  نتونست: 'نتوانست',
  تونست: 'توانست',
  میخاستم: 'می‌خواستم',
  نمیخاستم: 'نمی‌خواستم',
  میخاست: 'می‌خواست',
  رفتن: 'رفتن',
  اومد: 'آمد',
  اومدم: 'آمدم',
  اومده: 'آمده',
  اومدن: 'آمدند',
  نیومد: 'نیامد',
  برگردونم: 'برگردانم',
  برگردون: 'برگردان',
  میدونستم: 'می‌دانستم',
  نمیدونستم: 'نمی‌دانستم',
};
// Remove identity entries so words like دارم/رفتن/بگیرم are never flagged as informal
for (const [k, v] of Object.entries(COLLOQUIAL_MAP)) {
  if (k === v) delete COLLOQUIAL_MAP[k];
}
// Disambiguate بده (can mean "give!" or "bad is") — drop ambiguous standalone entry
delete COLLOQUIAL_MAP['بده'];

// Normalize Arabic diacritics and presentation forms to canonical bare Persian
export const MAX_IGNORED_WORDS = 500;
export const MAX_IGNORED_WORD_LENGTH = 80;

export function barePersian(w: string): string {
  return w
    .replace(/[\u064b-\u0655\u0670]/g, '')
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک');
}

// Homophone phonetic skeleton (maps Persian homophones to a single canonical letter)
export function phoneticKey(word: string): string {
  return barePersian(word)
    .replace(/[ذضظ]/g, 'ز')
    .replace(/[صث]/g, 'س')
    .replace(/ط/g, 'ت')
    .replace(/غ/g, 'ق')
    .replace(/ح/g, 'ه')
    .replace(/[آأإءع]/g, 'ا')
    .replace(/[ؤ]/g, 'و')
    .replace(/[ئ]/g, 'ی')
    .replace(/ۀ/g, 'ه');
}

// Mask URLs, emails, DOIs, code spans, font/citation/footnote markers with same-length NULs
// so all detected [start, end] offsets match the original raw string 1-to-1!
function maskNonProse(text: string): string {
  const chars = Array.from(text);
  const maskMatch = (re: RegExp) => {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      for (let i = m.index; i < m.index + m[0].length; i++) chars[i] = '\0';
      if (m[0].length === 0) re.lastIndex++;
    }
  };
  maskMatch(/\{\{\/?font(?::[\w-]+)?\}\}/g);
  maskMatch(/\[\[(?:شکل|جدول)\s+[^\]]+\]\]/g);
  maskMatch(/\[@[^\]]+\]/g);
  maskMatch(/\[\^[^\]]+\]/g);
  maskMatch(/`[^`]+`/g);
  maskMatch(/https?:\/\/[^\s)]+/gi);
  maskMatch(/www\.[^\s)]+/gi);
  maskMatch(/10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+/g);
  maskMatch(/[\w.+-]+@[\w-]+\.[\w.-]+/g);
  maskMatch(/!\[[^\]]*\]\([^)]+\)/g);
  return chars.join('');
}

const SUFFIXES = [
  'ترین',
  'تری',
  'تر',
  'هایم',
  'هایت',
  'هایش',
  'هایمان',
  'هایتان',
  'هایشان',
  'هایی',
  'های',
  'ها',
  'مان',
  'تان',
  'شان',
  'ام',
  'ات',
  'اش',
  'ان',
  'ای',
  'یی',
  'ین',
  'ون',
  'ی',
  'م',
  'ت',
  'ش',
];
const PREFIXES = ['نمی', 'می', 'بی', 'نا', 'ب', 'ن'];

function isKnownWithAffix(w: string, validSet: Set<string>): boolean {
  if (validSet.has(w)) return true;
  if (w.length < 4) return false;
  for (const s of SUFFIXES) {
    if (w.length > s.length + 1 && w.endsWith(s)) {
      const stem = w.slice(0, -s.length);
      if (validSet.has(stem)) return true;
    }
  }
  for (const p of PREFIXES) {
    if (w.length > p.length + 2 && w.startsWith(p)) {
      const rest = w.slice(p.length);
      if (validSet.has(rest)) return true;
    }
  }
  return false;
}

const PERSIAN_ALPHABET = Array.from('ابپتثجچحخدذرزژسشصضطظعغفقکگلمنوهی');
// Common Persian keyboard/homophone substitutions checked first for fast distance-1 lookup
function generateEditDistance1(word: string, validRank: Map<string, number>): string[] {
  const found = new Set<string>();
  const len = word.length;
  // Adjacent transpositions
  for (let i = 0; i < len - 1; i++) {
    if (word[i] === word[i + 1]) continue;
    const cand = word.slice(0, i) + word[i + 1] + word[i] + word.slice(i + 2);
    if (validRank.has(cand)) found.add(cand);
  }
  // Single deletions
  if (len >= 4) {
    for (let i = 0; i < len; i++) {
      const cand = word.slice(0, i) + word.slice(i + 1);
      if (validRank.has(cand)) found.add(cand);
    }
  }
  // Single substitutions
  for (let i = 0; i < len; i++) {
    const orig = word[i];
    for (const ch of PERSIAN_ALPHABET) {
      if (ch === orig) continue;
      const cand = word.slice(0, i) + ch + word.slice(i + 1);
      if (validRank.has(cand)) found.add(cand);
    }
  }
  // Single insertions
  for (let i = 0; i <= len; i++) {
    for (const ch of PERSIAN_ALPHABET) {
      const cand = word.slice(0, i) + ch + word.slice(i);
      if (validRank.has(cand)) found.add(cand);
    }
  }
  return Array.from(found)
    .sort((a, b) => (validRank.get(a) ?? 1e9) - (validRank.get(b) ?? 1e9))
    .slice(0, 3);
}

// Check if a word follows the ghalatyab `after` suffix table
function matchesAfterTail(word: string, tailSet: Set<string>): boolean {
  for (let i = 0; i < word.length - 2; i++) {
    if (tailSet.has(word.slice(i))) return true;
  }
  return false;
}

export function createSpellEngine(rules: GhalatyabRules, dict: SpellDict): SpellEngine {
  const loose = new Set(rules.loose || []);
  const afterMi = new Set(rules.after_mi || []);
  const afterHalf = new Set(rules.after_half || []);
  const afterMap = new Map<string, Set<string>>(
    Object.entries(rules.after || {}).map(([end, list]) => [end, new Set(list)]),
  );
  const wrongMap = new Map<string, string>(Object.entries(rules.wrong || {}));
  const miWrongMap = new Map<string, string>(Object.entries(rules.mi_wrong || {}));
  const keepSet = new Set((rules.keep || []).map(([a, b]) => `${a} ${b}`));
  const nearMap = new Map<string, string>();
  const nearWords = new Set<string>();
  for (const [side, ctx, w, repl] of rules.near || []) {
    nearMap.set(`${side}${ctx} ${w}`, repl);
    nearWords.add(w);
  }
  const halfNearMap = new Map<string, string>(
    (rules.half_near || []).map(([ctx, w, repl]) => [`${ctx}${ZWNJ}${w}`, repl]),
  );

  // Build valid dictionary rank map + phonetic skeleton index
  const validRank = new Map<string, number>();
  const validSet = new Set<string>(['الان']);
  const phoneticIndex = new Map<string, string[]>();
  const words = dict.words || [];
  for (let rank = 0; rank < words.length; rank++) {
    const w = words[rank];
    if (!validRank.has(w)) {
      validRank.set(w, rank);
      validSet.add(w);
    }
    const pk = phoneticKey(w);
    if (pk.length >= 2) {
      let bucket = phoneticIndex.get(pk);
      if (!bucket) {
        bucket = [];
        phoneticIndex.set(pk, bucket);
      }
      if (bucket.length < 4) bucket.push(w);
    }
  }

  return {
    checkBlock(blockId: string, text: string, opts: SpellCheckOptions = {}): SpellIssue[] {
      if (!text || text.length < 2) return [];
      const informalMode = Boolean(opts.informalMode);
      const maxIssues = opts.maxIssuesPerBlock ?? 80;
      const ignored = new Set((opts.ignoredWords || []).map((w) => barePersian(w.trim())));
      const masked = maskNonProse(text);
      const issues: SpellIssue[] = [];
      const seenRanges = new Set<string>();

      const push = (
        start: number,
        end: number,
        word: string,
        suggestions: string[],
        kind: SpellIssueKind,
      ) => {
        if (issues.length >= maxIssues) return;
        const norm = barePersian(word);
        if (ignored.has(norm) || ignored.has(word)) return;
        const key = `${start}:${end}`;
        if (seenRanges.has(key)) return;
        seenRanges.add(key);
        const ctxStart = Math.max(0, start - 18);
        const ctxEnd = Math.min(text.length, end + 18);
        const rawCtx = text.slice(ctxStart, ctxEnd).replace(/\s+/g, ' ').replace(/\{\{\/?font(?::[\w-]+)?\}\}/g, '').trim();
        const context = (ctxStart > 0 ? '…' : '') + rawCtx + (ctxEnd < text.length ? '…' : '');
        issues.push({
          id: `${blockId}:${start}:${end}:${kind}`,
          blockId,
          blockLabel: opts.blockLabel,
          start,
          end,
          word,
          context: context !== word ? context : undefined,
          suggestions: suggestions.filter((s) => s && s !== word),
          kind,
          label: SPELL_KIND_LABELS[kind],
        });
      };

      // Extract Persian word tokens with exact indices
      interface Tok {
        raw: string;
        bare: string;
        start: number;
        end: number;
      }
      const tokens: Tok[] = [];
      PERSIAN_WORD_RE.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = PERSIAN_WORD_RE.exec(masked)) !== null) {
        tokens.push({
          raw: m[0],
          bare: barePersian(m[0]),
          start: m.index,
          end: m.index + m[0].length,
        });
      }

      const isSingleSpace = (gap: string) => gap === ' ' || gap === '\u00a0';

      for (let ti = 0; ti < tokens.length; ti++) {
        if (issues.length >= maxIssues) break;
        const tok = tokens[ti];
        const prev = ti > 0 ? tokens[ti - 1] : null;
        const next = ti + 1 < tokens.length ? tokens[ti + 1] : null;
        const gapBefore = prev ? masked.slice(prev.end, tok.start) : '';
        const gapAfter = next ? masked.slice(tok.end, next.start) : '';
        const charBefore = tok.start > 0 ? masked[tok.start - 1] : '';
        const charAfter = tok.end < masked.length ? masked[tok.end] : '';

        // 1. Arabic letter codes (ي / ك) except in likely Arabic context
        if (/[يك]/.test(tok.raw)) {
          const ctx = masked.slice(Math.max(0, tok.start - 48), Math.min(masked.length, tok.end + 48));
          if (!/[ةإ]/.test(ctx) && !/^ال/.test(tok.raw)) {
            const fixed = tok.raw.replace(/ي/g, 'ی').replace(/ك/g, 'ک');
            push(tok.start, tok.end, tok.raw, [fixed], 'arabic');
            continue;
          }
        }

        // 2. Half-space check: می / نمی (including elongated میییی!) before verb
        if ((/^ن?می+$/.test(tok.bare) && next && isSingleSpace(gapAfter)) || ((tok.bare === 'می' || tok.bare === 'نمی') && next && isSingleSpace(gapAfter))) {
          const isOwnMi =
            /^مِ/.test(tok.raw) ||
            (tok.bare === 'می' &&
              (/[0-9۰-۹٠-٩]\s$/.test(masked.slice(Math.max(0, tok.start - 4), tok.start)) ||
                /^\s[0-9۰-۹٠-٩]/.test(masked.slice(tok.end, Math.min(masked.length, tok.end + 4))) ||
                afterMi.has(next.bare)));
          if (!isOwnMi && !ignored.has(`${tok.bare} ${next.bare}`)) {
            const pairCtx = masked.slice(Math.max(0, tok.start - 48), Math.min(masked.length, next.end + 48));
            const cleanNext = !/[ةإ]/.test(pairCtx) ? next.raw.replace(/ي/g, 'ی').replace(/ك/g, 'ک') : next.raw;
            push(tok.start, next.end, `${tok.raw}${gapAfter}${next.raw}`, [`${tok.raw}${ZWNJ}${cleanNext}`], 'halfspace');
          }
          continue;
        }

        // 3. Half-space check: loose suffixes (ها، تر، ترین، ...) and `after` word-ending pairs
        if (prev && isSingleSpace(gapBefore) && charAfter !== ZWNJ) {
          const tailSet = afterMap.get(tok.bare);
          const prevPart = prev.bare.split(ZWNJ).pop() || prev.bare;
          if (
            (loose.has(tok.bare) || (tailSet && matchesAfterTail(prevPart, tailSet))) &&
            !ignored.has(`${prev.bare} ${tok.bare}`) &&
            !ignored.has(tok.bare)
          ) {
            const pairCtx = masked.slice(Math.max(0, prev.start - 48), Math.min(masked.length, tok.end + 48));
            const normalizeArabic = !/[ةإ]/.test(pairCtx) && !/^ال/.test(prev.raw);
            const cleanPrev = normalizeArabic ? prev.raw.replace(/ي/g, 'ی').replace(/ك/g, 'ک') : prev.raw;
            const cleanTok = normalizeArabic ? tok.raw.replace(/ي/g, 'ی').replace(/ك/g, 'ک') : tok.raw;
            // Supersede an immediately preceding Arabic-letter issue on `prev` so 1 click fixes both cleanly
            const last = issues[issues.length - 1];
            if (last && last.kind === 'arabic' && last.start === prev.start && last.end === prev.end) {
              issues.pop();
              seenRanges.delete(`${last.start}:${last.end}`);
            }
            push(prev.start, tok.end, `${prev.raw}${gapBefore}${tok.raw}`, [`${cleanPrev}${ZWNJ}${cleanTok}`], 'halfspace');
            continue;
          }
        }

        // Skip compound middle pieces connected by ZWNJ on the right (unless checking half_near)
        if (charAfter === ZWNJ) continue;

        // 4. Context neighbour rules (R.near, e.g. «چرخه حیاط» -> «چرخه حیات»)
        if (nearWords.has(tok.bare)) {
          let repl: string | undefined;
          if (prev && isSingleSpace(gapBefore)) {
            repl = nearMap.get(`before${prev.bare} ${tok.bare}`);
          }
          if (!repl && next && isSingleSpace(gapAfter)) {
            for (let n = next.bare.length; !repl && n > 2; n--) {
              repl = nearMap.get(`after${next.bare.slice(0, n)} ${tok.bare}`);
            }
          }
          if (repl && repl !== tok.bare) {
            push(tok.start, tok.end, tok.raw, [repl], 'context');
            continue;
          }
        }

        // 5. Joined compound context rules (R.half_near, e.g. «قانون‌گزار» -> «قانون‌گذار»)
        if (charBefore === ZWNJ && prev && gapBefore === ZWNJ) {
          let repl: string | undefined;
          for (let i = 0; i < prev.bare.length - 1 && !repl; i++) {
            repl = halfNearMap.get(`${prev.bare.slice(i)}${ZWNJ}${tok.bare}`);
          }
          if (repl && repl !== tok.bare) {
            push(tok.start, tok.end, tok.raw, [repl], 'context');
            continue;
          }
        }

        // 6. Respect `R.keep` exceptions (e.g. «نماز می‌گزارم», «می ناب»)
        const prevTwo = ti > 1 && prev && /^ن?می$/.test(prev.bare) && gapBefore.length === 1 ? tokens[ti - 2] : prev;
        if (
          (prevTwo && keepSet.has(`${prevTwo.bare} ${tok.bare}`)) ||
          (prev && keepSet.has(`${prev.bare} ${tok.bare.replace(/^(ن?می|ب|ن)/, '')}`))
        ) {
          continue;
        }

        // 7. Special verb rules after می / نمی‌ (R.mi_wrong)
        if (charBefore === ZWNJ && prev && /^ن?می+$/.test(prev.bare) && gapBefore === ZWNJ) {
          const miFix = miWrongMap.get(tok.bare);
          if (miFix && miFix !== tok.bare) {
            push(tok.start, tok.end, tok.raw, [miFix], 'spelling');
            continue;
          }
        }

        // 8. Optional colloquial -> formal check (Layer 3 — SP03, OFF by default!)
        const colloquialTarget = Object.hasOwn(COLLOQUIAL_MAP, tok.bare)
          ? COLLOQUIAL_MAP[tok.bare]
          : undefined;
        if (colloquialTarget && charBefore !== ZWNJ) {
          if (informalMode) {
            push(tok.start, tok.end, tok.raw, [colloquialTarget], 'informal');
          }
          continue;
        }

        // 9. Explicit ghalatyab misspelling table (`R.wrong`, 50,541 entries!)
        const isAfterZwnj = charBefore === ZWNJ;
        if (!isAfterZwnj || afterHalf.has(tok.bare)) {
          const wrongFix = wrongMap.get(tok.bare);
          if (wrongFix !== undefined && wrongFix !== tok.bare) {
            push(tok.start, tok.end, tok.raw, wrongFix ? [wrongFix] : [], 'spelling');
            continue;
          }
        }

        // 10. Layer 2 (SP02): Valid Hazm dictionary + phonetic homophone skeleton + Edit-Distance-1
        // Skip short tokens, valid tanween adverbs (e.g. بعداً/واقعاً/مثلاً), ZWNJ parts, or non-Persian letters
        const isValidTanween =
          /\u064b$/.test(tok.raw) && tok.bare.length >= 3 && tok.bare.endsWith('ا') && validSet.has(tok.bare.slice(0, -1));
        if (
          isAfterZwnj ||
          isValidTanween ||
          tok.bare.length < 3 ||
          !PERSIAN_ONLY_RE.test(tok.bare) ||
          ignored.has(tok.bare) ||
          isKnownWithAffix(tok.bare, validSet)
        ) {
          continue;
        }

        // Avoid flagging words inside longer Latin/code sequences
        if (charBefore && /[A-Za-z0-9]/.test(charBefore)) continue;
        if (charAfter && /[A-Za-z0-9]/.test(charAfter)) continue;
        if (!PERSIAN_CHAR_RE.test(tok.raw)) continue;

        // 10a. Phonetic homophone match (catches «حزور» -> «حضور» instantly!)
        const pk = phoneticKey(tok.bare);
        const homophones = (phoneticIndex.get(pk) || []).filter(
          (w) => w !== tok.bare && !ignored.has(w),
        );
        if (homophones.length > 0) {
          const ranked = [...homophones]
            .sort((a, b) => (validRank.get(a) ?? 1e9) - (validRank.get(b) ?? 1e9))
            .slice(0, 3);
          push(tok.start, tok.end, tok.raw, ranked, 'phonetic');
          continue;
        }

        // 10b. Damerau-Levenshtein edit distance 1 against valid frequency dictionary
        if (tok.bare.length >= 4 && tok.bare.length <= 16) {
          const dist1 = generateEditDistance1(tok.bare, validRank).filter((w) => !ignored.has(w));
          if (dist1.length > 0) {
            push(tok.start, tok.end, tok.raw, dist1, 'typo');
          }
        }
      }

      return issues;
    },
  };
}

export function applySpellFix(text: string, issue: SpellIssue, replacement: string): string {
  if (issue.start < 0 || issue.end > text.length || issue.start > issue.end) return text;
  if (text.slice(issue.start, issue.end) !== issue.word) return text;
  return text.slice(0, issue.start) + replacement + text.slice(issue.end);
}

/**
 * Safely apply multiple unambiguous fixes inside one text string in descending offset order
 * so earlier edits never shift later [start, end] indices.
 */
export function applyBatchSpellFixes(
  text: string,
  issues: SpellIssue[],
): { text: string; applied: number } {
  const safe = issues
    .filter(
      (i) =>
        (i.kind === 'spelling' || i.kind === 'arabic' || i.kind === 'halfspace' || i.kind === 'context') &&
        i.suggestions.length === 1,
    )
    .sort((a, b) => b.start - a.start);
  let out = text;
  let applied = 0;
  let lastStart = Infinity;
  for (const issue of safe) {
    if (issue.end > lastStart) continue; // skip overlapping range
    const next = applySpellFix(out, issue, issue.suggestions[0]);
    if (next !== out) {
      out = next;
      lastStart = issue.start;
      applied++;
    }
  }
  return { text: out, applied };
}
