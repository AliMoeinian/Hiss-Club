import type { EditorSettings, LocalProfile, WritingDoc } from '../types';

export const DOCS_KEY = 'hissclub_docs_v1';
export const SETTINGS_KEY = 'hissclub_settings_v1';
export const ACTIVE_ID_KEY = 'hissclub_active_doc_v1';
export const PROFILE_KEY = 'hissclub_profile_v1';

export const DEFAULT_SETTINGS: EditorSettings = {
  theme: 'cream',
  focusScope: 'off',
  typewriterMode: false,
  fontScale: 'md',
  fontFamily: 'vazirmatn',
  measureWidth: 'comfortable',
  showLineStats: true,
  digitStyle: 'fa',
};

const WELCOME_DOC_CONTENT = `درود به سکوت.

اینجا «هیس!» است؛ یک کاغذ آرام و بدون شلوغی برای نوشتن مقاله‌ها، یادداشت‌ها، پایان‌نامه‌ها و هر فکری که نیاز به تمرکز خالص دارد.[^1]

از نوار پایین می‌توانی **تصویر با توضیح**، **پاورقی**، **جدول عادی یا علمی (LaTeX)** و در حالت **نوشتن مقاله** حتی **منابع درگ‌انددراپ** اضافه کنی.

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
    const parsed = JSON.parse(raw) as LocalProfile;
    if (parsed && typeof parsed.name === 'string' && parsed.name.trim()) return parsed;
  } catch {
    // ignore
  }
  return null;
}

export function saveProfile(name: string): LocalProfile {
  const profile: LocalProfile = {
    name: name.trim(),
    createdAt: new Date().toISOString(),
  };
  localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  return profile;
}

export function clearProfileAndAllData(): void {
  localStorage.removeItem(PROFILE_KEY);
  localStorage.removeItem(DOCS_KEY);
  localStorage.removeItem(ACTIVE_ID_KEY);
}

export function loadDocs(): WritingDoc[] {
  try {
    const raw = localStorage.getItem(DOCS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as WritingDoc[];
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // ignore corrupt storage
  }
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
  saveDocs(initial);
  return initial;
}

export function saveDocs(docs: WritingDoc[]): boolean {
  try {
    localStorage.setItem(DOCS_KEY, JSON.stringify(docs));
    return true;
  } catch {
    return false;
  }
}

export function loadActiveDocId(docs: WritingDoc[]): string {
  const saved = localStorage.getItem(ACTIVE_ID_KEY);
  if (saved && docs.some((d) => d.id === saved)) return saved;
  return docs[0]?.id || '';
}

export function saveActiveDocId(id: string): void {
  localStorage.setItem(ACTIVE_ID_KEY, id);
}

export function loadSettings(): EditorSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<EditorSettings>) };
  } catch {
    // ignore
  }
  return DEFAULT_SETTINGS;
}

export function saveSettings(settings: EditorSettings): void {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

export function downloadTextFile(filename: string, content: string, mime = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function safeFilename(title: string, ext: string): string {
  const cleaned = (title || 'یادداشت-هیس')
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, '-')
    .slice(0, 60);
  return `${cleaned}.${ext}`;
}
