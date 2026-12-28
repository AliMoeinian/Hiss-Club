import 'fake-indexeddb/auto';
import { test, expect, vi } from 'vitest';
import { transact, snapshots, reconcile } from '../src/lib/library';
import { createBlankDoc, DOCS_KEY, DEFAULT_SETTINGS } from '../src/lib/storage';
import { documents, preferences, readBackup, mediaIds } from '../src/lib/backup';
import { getImageById } from '../src/lib/imageStore';
import { exportDocToDocx } from '../src/lib/docxExport';
const a = createBlankDoc('A'),
  b = createBlankDoc('B');
const raw = new Map<string, string>();
vi.stubGlobal('localStorage', { getItem: (k: string) => raw.get(k) ?? null });
test('migration rejects damaged json without writing', async () => {
  raw.set(DOCS_KEY, 'bad');
  await expect(transact()).rejects.toThrow();
  expect(raw.get(DOCS_KEY)).toBe('bad');
});
test('migration and race', async () => {
  raw.set(DOCS_KEY, JSON.stringify([a, b]));
  const base = await transact();
  expect(base.docs).toEqual([a, b]);
  await Promise.all([
    transact({ base, docs: [{ ...a, title: 'X' }, b] }),
    transact({ base, docs: [a, { ...b, title: 'Y' }] }),
  ]);
  expect((await transact()).docs.map((d) => d.title)).toEqual(['X', 'Y']);
  const c = await transact({ base, docs: [{ ...a, title: 'Z' }, b] });
  expect(c.conflict).toBe(true);
  expect(c.docs.length).toBe(3);
  await expect(transact({ base, docs: [a], replace: true })).rejects.toThrow();
});
test('deletion history, rollback and reset fence', async () => {
  const base = await transact();
  const next = await transact({ base, docs: base.docs.slice(1) });
  expect((await snapshots())[0].doc.title).toBe('X');
  const image = {
    id: 'img_abc',
    width: 1,
    height: 1,
    mime: 'image/png',
    name: 'a',
    dataUrl: 'abc',
    createdAt: a.createdAt,
  };
  await expect(
    transact({ base: next, docs: [a], images: [image, image], replace: true }),
  ).rejects.toThrow();
  expect(await getImageById(image.id)).toBeNull();
  expect((await transact()).docs).toEqual(next.docs);
  await transact({ base: next, docs: [createBlankDoc()], clear: true });
  expect(await snapshots()).toEqual([]);
  await expect(transact({ base: next, docs: [a] })).rejects.toThrow();
});
test('concurrent delete and edit', () => {
  const r = reconcile([a, b], [b], [{ ...a, title: 'change' }, b]);
  expect(r.conflict).toBe(true);
  expect(r.docs.length).toBe(2);
});
test.each([
  null,
  1,
  {},
  [],
  [null],
  [a, a],
  [{ ...a, id: '' }],
  [{ ...a, content: 4 }],
  [{ ...a, nodes: [{}] }],
  [{ ...a, nodes: [{ id: 't', type: 'table' }] }],
  [{ ...a, footnotes: [null] }],
  [{ ...a, docMode: 'x' }],
])('invalid archive %#', (data) => {
  expect(documents.safeParse(data).success).toBe(false);
});
test('legacy and versioned backup', async () => {
  const read = (data: unknown) => readBackup(new File([JSON.stringify(data)], 'docs.json'));
  expect((await read([a])).docs).toEqual([a]);
  const v = { version: 2, createdAt: a.createdAt, settings: DEFAULT_SETTINGS, docs: [a], images: [] };
  expect((await read(v)).docs).toEqual([a]);
  await expect(read({ ...v, version: 3 })).rejects.toThrow();
  const pic = { ...a, content: '![a](hiss-img:img_1)' };
  expect(mediaIds([pic, pic])).toEqual(['img_1']);
  await expect(read({ ...v, docs: [pic] })).rejects.toThrow();
  expect((await read([pic])).missing).toBe(1);
});
test('DOCX archive', async () => {
  const file = await exportDocToDocx({ ...a, content: 'سلام دنیا' }, 'vazirmatn');
  expect(await file.slice(0, 2).text()).toBe('PK');
});

test('edit one of 500 documents without changing neighbours', async () => {
  const docs = Array.from({ length: 500 }, (_, i) => createBlankDoc('doc ' + i));
  const base = await transact({ base: await transact(), docs, replace: true });
  const edited = [...docs];
  edited[123] = { ...docs[123], title: 'changed' };
  await transact({ base, docs: edited });
  expect((await transact()).docs).toEqual(edited);
});

test('A03 empty, corrupt, and oversized backup files are rejected cleanly', async () => {
  await expect(readBackup(new File([], 'empty.json'))).rejects.toThrow('خالی');
  await expect(readBackup(new File(['{bad json'], 'bad.json'))).rejects.toThrow('JSON');
  const huge = new File(['[]'], 'huge.json');
  Object.defineProperty(huge, 'size', { value: 101 * 1024 * 1024 });
  await expect(readBackup(huge)).rejects.toThrow('سقف');
});

test('A09 multiple polish checkpoints persist independently without losing earlier snapshot', async () => {
  const d1 = createBlankDoc('DocOne');
  const d2 = createBlankDoc('DocTwo');
  const base = await transact({ base: await transact(), docs: [d1, d2], replace: true });
  const next = [
    { ...d1, title: 'DocOne Polished' },
    { ...d2, title: 'DocTwo Polished' },
  ];
  await transact({ base, docs: next, checkpoints: [d1, d2] });
  const hist = await snapshots();
  const polishTitles = hist.filter((h) => h.reason === 'پیش از اصلاح فارسی').map((h) => h.doc.title);
  expect(polishTitles).toContain('DocOne');
  expect(polishTitles).toContain('DocTwo');
});

test('A09 migration keeps legacy localStorage intact and supports meta rollback without schemaVersion', async () => {
  const { openDB } = await import('../src/lib/imageStore');
  const db = await openDB();
  const current = await transact();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('meta', 'readwrite');
    tx.objectStore('meta').put(
      { epoch: current.epoch, revision: current.revision, order: current.docs.map((d) => d.id) },
      'library',
    );
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
  // Reading legacy meta without schemaVersion still succeeds cleanly!
  expect((await transact()).docs).toEqual(current.docs);
  // Restore one snapshot copy without mutating other docs
  const snap = (await snapshots())[0];
  const copy = { ...snap.doc, id: 'restored_copy' };
  const after = await transact({ base: current, docs: [copy, ...current.docs] });
  expect(after.docs.some((d) => d.id === 'restored_copy')).toBe(true);
  expect(current.docs.every((orig) => after.docs.some((d) => d.id === orig.id && d.content === orig.content))).toBe(true);
});

test('A06 concurrent rename vs edit and append restore vs edit keep all versions', () => {
  const d1 = { ...createBlankDoc('Alpha'), content: 'one' };
  const d2 = { ...createBlankDoc('Beta'), content: 'two' };
  const d3 = { ...createBlankDoc('Restored'), content: 'three' };
  const r1 = reconcile([d1, d2], [{ ...d1, title: 'Alpha Renamed' }, d2], [{ ...d1, content: 'one edited' }, d2]);
  expect(r1.conflict).toBe(true);
  expect(r1.docs.length).toBe(3);
  const r2 = reconcile([d1, d2], [d3, d1, d2], [d1, { ...d2, title: 'Beta Edited' }]);
  expect(r2.conflict).toBe(false);
  expect(r2.docs.map((d) => d.title)).toEqual(['Restored', 'Alpha', 'Beta Edited']);
});

test('v0.7.0 backup preferences accept all 8 themes, 6 paper styles, and legacy omitted fields', () => {
  const themes = ['cream', 'sepia', 'sage', 'sky', 'blush', 'paper', 'night', 'slate'] as const;
  const styles = ['plain', 'lined', 'notebook', 'dotted', 'grid', 'kraft'] as const;
  for (const theme of themes) {
    for (const paperStyle of styles) {
      expect(preferences.safeParse({ ...DEFAULT_SETTINGS, theme, paperStyle }).success).toBe(true);
    }
  }
  const legacy: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  delete legacy.paperStyle;
  delete legacy.spellcheck;
  delete legacy.spellcheckInformal;
  expect(preferences.safeParse(legacy).success).toBe(true);
  expect(preferences.safeParse({ ...DEFAULT_SETTINGS, theme: 'neon' }).success).toBe(false);
  expect(preferences.safeParse({ ...DEFAULT_SETTINGS, paperStyle: 'comic' }).success).toBe(false);
  expect(documents.safeParse([{ ...a, ignoredWords: ['حزور', 'مثال'] }]).success).toBe(true);
});
