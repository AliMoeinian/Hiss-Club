import type {
  DigitStyle,
  EditorSettings,
  FontScale,
  LocalProfile,
  MeasureWidth,
  PaperStyle,
  PaperTheme,
  WritingDoc,
} from '../types';
import { isFontFamilyId } from './fonts';

export const DOCS_KEY = 'hissclub_docs_v1';
export const SETTINGS_KEY = 'hissclub_settings_v1';
export const ACTIVE_ID_KEY = 'hissclub_active_doc_v1';
export const PROFILE_KEY = 'hissclub_profile_v1';

const THEMES = new Set<PaperTheme>(['cream', 'sepia', 'sage', 'sky', 'blush', 'paper', 'night', 'slate']);
const PAPER_STYLES = new Set<PaperStyle>(['plain', 'lined', 'notebook', 'dotted', 'grid', 'kraft']);
const FOCUS_SCOPES = new Set(['off', 'paragraph', 'sentence']);
const FONT_SCALES = new Set<FontScale>(['sm', 'md', 'lg', 'xl']);
const MEASURES = new Set<MeasureWidth>(['narrow', 'comfortable', 'wide']);
const DIGIT_STYLES = new Set<DigitStyle>(['fa', 'en', 'keep']);
const DEGREES = new Set(['bachelor', 'master', 'phd']);

function stripControlChars(input: string): string {
  return input.replace(/[\x00-\x1f\x7f]+/g, '');
}

export const DEFAULT_SETTINGS: EditorSettings = {
  theme: 'cream',
  paperStyle: 'plain',
  focusScope: 'off',
  typewriterMode: false,
  fontScale: 'md',
  fontFamily: 'vazirmatn',
  measureWidth: 'comfortable',
  showLineStats: true,
  digitStyle: 'fa',
  spellcheck: false,
  spellcheckInformal: false,
};

const WELCOME_DOC_CONTENT = `درود به سکوت.

اینجا «هیس!» است؛ یک کاغذ آرام و بدون شلوغی برای نوشتن مقاله‌ها، یادداشت‌ها، پایان‌نامه‌ها و هر فکری که نیاز به تمرکز خالص دارد.[^1]

از نوار پایین می‌توانی **تصویر با توضیح**، **پاورقی**، **جدول عادی یا علمی (LaTeX)** و در حالت **نوشتن مقاله** حتی **منابع Drag & Drop** اضافه کنی.

> با ابزار **اصلاح فارسی** می‌توانید نیم‌فاصله‌ها، تنوین‌ها، حروف عربی، گیومه فارسی و فاصله‌گذاری علائم را با یک کلیک مرتب کنید و در صورت نیاز برگردانید.

:::table-latex مقایسه ویژگی‌های اصلی هیس‌کلاب
| ویژگی | ویرایشگرهای معمولی | هیس‌کلاب |
| --- | --- | --- |
| پاورقی دوزبانه | دستی و زمان‌بر | فارسی در متن، انگلیسی چپ‌چین در پایین |
| جدول علمی (Booktabs) | نیازمند کامپایل | تعاملی در صفحه + خروجی Word و PDF |
| حریم خصوصی | آپلود روی سرور | کاملاً محلی در مرورگر شما |
:::

وقتی نوشته‌ات آماده شد، با یک کلیک خروجی **Word (.docx)** یا **PDF استاندارد A4** بگیر.

[^1]: Footnote numbering uses Persian superscript in the text and left-aligned English numbering in the footer.`;

export function createId(): string {
  return 'd_' + Math.random().toString(36).slice(2, 9) + Date.now().toString(36);
}

export function createBlankDoc(title = ''): WritingDoc {
  const now = new Date().toISOString();
  return {
    id: createId(),
    title,
    content: '',
    docMode: 'note',
    pinned: false,
    wordGoal: 500,
    createdAt: now,
    updatedAt: now,
  };
}

export function loadProfile(): LocalProfile | null {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const record = parsed as Record<string, unknown>;
    if (typeof record.name !== 'string') return null;
    const cleanName = stripControlChars(record.name).trim().slice(0, 64);
    if (!cleanName) return null;
    const profile: LocalProfile = {
      name: cleanName,
      createdAt:
        typeof record.createdAt === 'string' && Number.isFinite(Date.parse(record.createdAt))
          ? record.createdAt
          : new Date().toISOString(),
    };
    if (typeof record.degree === 'string' && DEGREES.has(record.degree)) {
      profile.degree = record.degree as LocalProfile['degree'];
    }
    return profile;
  } catch {
    // ignore
  }
  return null;
}

export function saveProfile(name: string, degree?: LocalProfile['degree']): LocalProfile {
  const cleanName = stripControlChars(name).trim().slice(0, 64);
  const safeDegree = degree && DEGREES.has(degree) ? degree : undefined;
  const profile: LocalProfile = {
    name: cleanName,
    degree: safeDegree,
    createdAt: loadProfile()?.createdAt ?? new Date().toISOString(),
  };
  localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  return profile;
}

export function clearProfileAndAllData(): void {
  for(const key of [PROFILE_KEY,DOCS_KEY,ACTIVE_ID_KEY,SETTINGS_KEY,'hissclub_shared_notes_v1']) localStorage.removeItem(key);
}

export function initialDocs(): WritingDoc[] {
  const now = new Date().toISOString();
  const initial: WritingDoc[] = [
    {
      id: 'welcome-doc',
      title: 'یادداشت اول: جایی برای فکرهای آرام',
      content: WELCOME_DOC_CONTENT,
      docMode: 'note',
      pinned: true,
      wordGoal: 300,
      createdAt: now,
      updatedAt: now,
    },
  ];

  return initial;
}

export function loadActiveDocId(docs: WritingDoc[]): string {
  let saved=null;
  try{saved=localStorage.getItem(ACTIVE_ID_KEY)}catch{return docs[0]?.id || ''}
  if (saved && docs.some((d) => d.id === saved)) return saved;
  return docs[0]?.id || '';
}

export function saveActiveDocId(id: string): void {
  localStorage.setItem(ACTIVE_ID_KEY, id);
}

export function loadSettings(): EditorSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return DEFAULT_SETTINGS;
    const s = parsed as Record<string, unknown>;
    return {
      theme:
        typeof s.theme === 'string' && THEMES.has(s.theme as PaperTheme)
          ? (s.theme as PaperTheme)
          : DEFAULT_SETTINGS.theme,
      paperStyle:
        typeof s.paperStyle === 'string' && PAPER_STYLES.has(s.paperStyle as PaperStyle)
          ? (s.paperStyle as PaperStyle)
          : DEFAULT_SETTINGS.paperStyle,
      focusScope:
        typeof s.focusScope === 'string' && FOCUS_SCOPES.has(s.focusScope)
          ? (s.focusScope as EditorSettings['focusScope'])
          : DEFAULT_SETTINGS.focusScope,
      typewriterMode:
        typeof s.typewriterMode === 'boolean' ? s.typewriterMode : DEFAULT_SETTINGS.typewriterMode,
      showLineStats:
        typeof s.showLineStats === 'boolean' ? s.showLineStats : DEFAULT_SETTINGS.showLineStats,
      fontScale:
        typeof s.fontScale === 'string' && FONT_SCALES.has(s.fontScale as FontScale)
          ? (s.fontScale as FontScale)
          : DEFAULT_SETTINGS.fontScale,
      fontFamily:
        typeof s.fontFamily === 'string' && isFontFamilyId(s.fontFamily)
          ? s.fontFamily
          : DEFAULT_SETTINGS.fontFamily,
      measureWidth:
        typeof s.measureWidth === 'string' && MEASURES.has(s.measureWidth as MeasureWidth)
          ? (s.measureWidth as MeasureWidth)
          : DEFAULT_SETTINGS.measureWidth,
      digitStyle:
        typeof s.digitStyle === 'string' && DIGIT_STYLES.has(s.digitStyle as DigitStyle)
          ? (s.digitStyle as DigitStyle)
          : DEFAULT_SETTINGS.digitStyle,
      spellcheck: typeof s.spellcheck === 'boolean' ? s.spellcheck : DEFAULT_SETTINGS.spellcheck,
      spellcheckInformal:
        typeof s.spellcheckInformal === 'boolean'
          ? s.spellcheckInformal
          : DEFAULT_SETTINGS.spellcheckInformal,
    };
  } catch {
    // ignore
  }
  return DEFAULT_SETTINGS;
}

export function saveSettings(settings: EditorSettings): void {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

export function downloadTextFile(filename: string, content: string, mime = 'text/plain;charset=utf-8'): void {
  const safeName =
    stripControlChars(filename)
      .replace(/[\\/:*?"<>|]+/g, '-')
      .replace(/^\.+/, '')
      .trim() || 'hissclub.txt';
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function safeFilename(title: string, ext: string): string {
  const safeExt = ext.replace(/[^a-z0-9]/gi, '').slice(0, 10) || 'txt';
  const cleaned =
    stripControlChars(title || 'یادداشت-هیس')
      .trim()
      .replace(/[\\/:*?"<>|]+/g, '-')
      .replace(/\s+/g, '-')
      .replace(/^[.-]+/, '')
      .slice(0, 60) || 'یادداشت-هیس';
  return `${cleaned}.${safeExt}`;
}
