import { proposalImages, isMediaKey, readCells } from './proposalMedia';
import { z } from 'zod';
import type { WritingDoc, EditorSettings, StoredImage } from '../types';
import { getImagesMap, extractImageIdsFromMarkdown } from './imageStore';
import { downloadTextFile } from './storage';
import { MAX_IGNORED_WORDS, MAX_IGNORED_WORD_LENGTH } from './spellcheck';

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const id = z
  .string()
  .regex(/^[\w-]{1,128}$/)
  .refine((k) => !FORBIDDEN_KEYS.has(k));
const text = z.string();
const unique = (items: { id: string }[]) => new Set(items.map((x) => x.id)).size === items.length;
const entries = z.array(z.object({ id, text })).max(5000).refine(unique);
const caption = { caption: text, captionPosition: z.enum(['top', 'bottom']).optional() };
const table = z
  .object({
    ...caption,
    style: z.enum(['latex', 'normal', 'zebra', 'minimal', 'editorial']),
    headers: z.array(text).min(1).max(200),
    rows: z.array(z.array(text)).max(10000),
    aligns: z.array(z.enum(['left', 'center', 'right'])),
    summary: z
      .object({
        enabled: z.boolean(),
        ops: z.array(z.enum(['none', 'sum', 'avg', 'min', 'max', 'count'])),
        excludedRows: z.array(z.number().int().nonnegative()).optional(),
      })
      .optional(),
  })
  .refine(
    (t) => t.headers.length === t.aligns.length && t.rows.every((r) => r.length === t.headers.length),
  );
const node = z.discriminatedUnion('type', [
  z.object({ id, type: z.literal('paragraph'), text }),
  z.object({ id, type: z.literal('blockquote'), text }),
  z.object({
    id,
    type: z.literal('heading'),
    level: z.union([z.literal(1), z.literal(2), z.literal(3)]),
    text,
  }),
  z.object({ id, type: z.literal('image'), src: z.string().regex(/^hiss-img:img_[\w-]+$/), ...caption }),
  z.object({ id, type: z.literal('table'), table }),
]);
const date = text.refine((s) => Number.isFinite(Date.parse(s)));
export const documents = z
  .array(
    z.object({
      id,
      title: text,
      content: text,
      proposal: z
        .object({
          degree: z.enum(['bachelor', 'master', 'phd']),
          fields: z.record(id, text).refine((fields) =>
            Object.entries(fields).every(([key, value]) => {
              if (isMediaKey(key)) return !value || /^img_[\w-]+$/.test(value);
              if (/^table\d+$/.test(key)) return readCells(value).length > 0;
              if (key === 'advisors') return /^(?:[1-9]|10)$/.test(value);
              return true;
            }),
          ),
        })
        .optional(),
      docMode: z.enum(['note', 'article']).optional(),
      nodes: z.array(node).max(20000).refine(unique).optional(),
      footnotes: entries.optional(),
      references: entries.optional(),
      ignoredWords: z.array(z.string().max(MAX_IGNORED_WORD_LENGTH)).max(MAX_IGNORED_WORDS).optional(),
      pinned: z.boolean(),
      wordGoal: z.number().nonnegative(),
      createdAt: date,
      updatedAt: date,
    }),
  )
  .min(1)
  .max(5000)
  .refine(unique);
export const preferences = z.object({
  theme: z.enum(['cream', 'sepia', 'sage', 'sky', 'blush', 'paper', 'night', 'slate']),
  paperStyle: z.enum(['plain', 'lined', 'notebook', 'dotted', 'grid', 'kraft']).optional(),
  focusScope: z.enum(['off', 'paragraph', 'sentence']),
  typewriterMode: z.boolean(),
  showLineStats: z.boolean(),
  fontScale: z.enum(['sm', 'md', 'lg', 'xl']),
  fontFamily: z.enum([
    'bnazanin',
    'bzar',
    'btitr',
    'vazirmatn',
    'amiri',
    'harmattan',
    'noto-naskh',
    'markazi',
    'reem-kufi',
  ]),
  measureWidth: z.enum(['narrow', 'comfortable', 'wide']),
  digitStyle: z.enum(['fa', 'en', 'keep']),
  spellcheck: z.boolean().optional(),
  spellcheckInformal: z.boolean().optional(),
});
const image = z
  .object({
    id: z.string().regex(/^img_[\w-]+$/),
    name: text,
    mime: z.enum(['image/png', 'image/jpeg']),
    dataUrl: z
      .string()
      .max(12000000)
      .regex(/^data:image\/(png|jpeg);base64,[a-zA-Z0-9+/]+=*$/),
    width: z.number().int().positive().max(1400),
    height: z.number().int().positive().max(1400),
    createdAt: date,
  })
  .refine((img) => img.dataUrl.startsWith('data:' + img.mime + ';'));
const archive = z.object({
  version: z.literal(2),
  createdAt: date,
  docs: documents,
  settings: preferences,
  images: z.array(image).max(2000).refine(unique),
});
export const limit = 100 * 1024 * 1024;
export function mediaIds(docs: WritingDoc[]) {
  return [
    ...new Set(
      docs.flatMap((d) => [
        ...(d.proposal ? proposalImages(d.proposal.fields) : extractImageIdsFromMarkdown(d.content)),
        ...(d.nodes ?? []).flatMap((n) => (n.type === 'image' ? [n.src.slice(9)] : [])),
      ]),
    ),
  ];
}
export async function downloadBackup(docs: WritingDoc[], settings: EditorSettings) {
  const ids = mediaIds(docs);
  const images = Object.values(await getImagesMap(ids));
  if (images.length !== ids.length) throw Error('تصویر پیدا نشد');
  const data = JSON.stringify(
    archive.parse({ version: 2, createdAt: new Date().toISOString(), docs, settings, images }),
  );
  if (new Blob([data]).size > limit) throw Error('حجم زیاد');
  downloadTextFile('hissclub-' + Date.now() + '.json', data, 'application/json');
}
export async function readBackup(file: File) {
  if (file.size === 0) throw Error('فایل پشتیبان خالی است.');
  if (file.size > limit) throw Error('حجم فایل پشتیبان بیش از سقف مجاز است.');
  let raw: unknown;
  try {
    raw = JSON.parse(await file.text());
  } catch {
    throw Error('ساختار فایل JSON نامعتبر است.');
  }
  if (Array.isArray(raw)) {
    const docs = documents.parse(raw);
    const ids = mediaIds(docs);
    const existing = await getImagesMap(ids);
    return {
      docs,
      images: [] as StoredImage[],
      settings: undefined,
      missing: ids.filter((id) => !existing[id]).length,
    };
  }
  const parsed = archive.parse(raw);
  const ids = new Set(mediaIds(parsed.docs));
  if (ids.size !== parsed.images.length || parsed.images.some((i) => !ids.has(i.id)))
    throw Error('تصویر ناقص');
  const mapping = new Map<string, string>();
  for (const img of parsed.images) {
    const decoded = new Image();
    decoded.src = img.dataUrl;
    await decoded.decode();
    if (decoded.naturalWidth !== img.width || decoded.naturalHeight !== img.height)
      throw Error('تصویر نامعتبر');
    const next =
      'img_' + Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) => n.toString(36)).join('_');
    mapping.set(img.id, next);
    img.id = next;
  }
  for (const doc of parsed.docs) {
    if (doc.proposal) {
      const fields = doc.proposal.fields;
      for (const [key, value] of Object.entries(fields))
        if (isMediaKey(key)) fields[key] = mapping.get(value) ?? '';
    } else {
      doc.content = doc.content.replace(/\(hiss-img:(img_[a-zA-Z0-9_]+)\)/g, (_, key: string) => {
        const next = mapping.get(key);
        if (!next) throw Error('تصویر نامعتبر');
        return `(hiss-img:${next})`;
      });
    }
    for (const n of doc.nodes ?? []) {
      if (n.type === 'image') {
        const next = mapping.get(n.src.slice(9));
        if (!next) throw Error('تصویر نامعتبر');
        n.src = 'hiss-img:' + next;
      }
    }
  }
  return { ...parsed, missing: 0 };
}
