export type PaperTheme = 'cream' | 'sepia' | 'sage' | 'sky' | 'blush' | 'paper' | 'night' | 'slate';
export type PaperStyle = 'plain' | 'lined' | 'notebook' | 'dotted' | 'grid' | 'kraft';
export type FocusScope = 'off' | 'paragraph' | 'sentence';
export type DigitStyle = 'fa' | 'en' | 'keep';
export type FontScale = 'sm' | 'md' | 'lg' | 'xl';
export type MeasureWidth = 'narrow' | 'comfortable' | 'wide';
export type DocMode = 'note' | 'article';
export type FontFamilyId =
  | 'vazirmatn'
  | 'bnazanin'
  | 'bzar'
  | 'btitr'
  | 'noto-naskh'
  | 'amiri'
  | 'markazi'
  | 'harmattan'
  | 'reem-kufi';

export type TableStyle = 'latex' | 'normal' | 'zebra' | 'minimal' | 'editorial';
export type TableMathOp = 'none' | 'sum' | 'avg' | 'min' | 'max' | 'count';

export interface TableSummaryConfig {
  enabled: boolean;
  ops: TableMathOp[]; // one per column
  excludedRows?: number[]; // row indices manually unchecked from math!
}

export interface ParsedTable {
  style: TableStyle;
  caption: string;
  captionPosition?: 'top' | 'bottom';
  headers: string[];
  rows: string[][];
  aligns: Array<'right' | 'center' | 'left'>;
  summary?: TableSummaryConfig;
}

export const degrees = { bachelor: 'کارشناسی', master: 'کارشناسی ارشد', phd: 'دکترا' } as const;
export type Degree = keyof typeof degrees;
export interface Proposal {
  degree: Degree;
  fields: Record<string, string>;
}

export interface LocalProfile {
  degree?: Degree;
  name: string;
  createdAt: string;
}

export interface RefWarning {
  nodeId: string;
  matchText: string;
  kind: 'table' | 'figure';
  mentionedNum: number;
  reason: string;
}

export interface FootnoteEntry {
  id: string; // stable internal key (e.g., "fn_1")
  text: string;
}

export interface ReferenceEntry {
  id: string; // stable internal key (e.g., "ref_1") — order in array determines [1], [2], ...
  text: string;
}

export type DocNode =
  | { id: string; type: 'paragraph'; text: string } // contains inline [^fn_id] and [@ref_id] tokens internally, NEVER shown raw!
  | { id: string; type: 'heading'; level: 1 | 2 | 3; text: string }
  | { id: string; type: 'blockquote'; text: string }
  | { id: string; type: 'image'; src: string; caption: string; captionPosition?: 'top' | 'bottom' }
  | { id: string; type: 'table'; table: ParsedTable };

export interface WritingDoc {
  proposal?: Proposal;
  id: string;
  title: string;
  content: string; // kept synced as clean Markdown for export/share/backup
  docMode?: DocMode;
  nodes?: DocNode[];
  footnotes?: FootnoteEntry[];
  references?: ReferenceEntry[];
  ignoredWords?: string[];
  pinned: boolean;
  wordGoal: number;
  createdAt: string;
  updatedAt: string;
  publishedSlug?: string;
}

export interface EditorSettings {
  theme: PaperTheme;
  paperStyle?: PaperStyle;
  focusScope: FocusScope;
  typewriterMode: boolean;
  fontScale: FontScale;
  fontFamily: FontFamilyId;
  measureWidth: MeasureWidth;
  showLineStats: boolean;
  digitStyle: DigitStyle;
  spellcheck?: boolean;
  spellcheckInformal?: boolean;
}

export interface PolishOptions {
  fixArabicChars: boolean;
  fixHalfSpaces: boolean;
  fixTanween: boolean;
  fixPunctuation: boolean;
  fixQuotes: boolean;
  fixEllipsis: boolean;
  fixSpaces: boolean;
  fixLineWraps: boolean;
  digitStyle: DigitStyle;
}

export interface PolishReport {
  text: string;
  arabicChars: number;
  halfSpaces: number;
  tanween: number;
  punctuation: number;
  quotes: number;
  ellipsis: number;
  spaces: number;
  lineWraps: number;
  digits: number;
  repeatedWords: string[];
  totalChanges: number;
}

export interface SharedNote {
  slug: string;
  title: string;
  content: string;
  theme: PaperTheme;
  created_at: string;
  updated_at?: string;
}

export interface StoredImage {
  id: string;
  name: string;
  mime: string;
  dataUrl: string;
  width: number;
  height: number;
  createdAt: string;
}
