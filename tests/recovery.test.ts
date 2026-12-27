import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { IDBFactory, IDBObjectStore } from 'fake-indexeddb';
import { snapshots, transact } from '../src/lib/library';
import { createBlankDoc, DOCS_KEY } from '../src/lib/storage';
import { openDB } from '../src/lib/imageStore';

const original = [createBlankDoc('One'), createBlankDoc('Two')];
const legacy = JSON.stringify(original);
beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('localStorage', { getItem: (k: string) => (k === DOCS_KEY ? legacy : null) });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function interruptWrite(store: string) {
  const put = IDBObjectStore.prototype.put;
  return vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
    this: IDBObjectStore,
    value: unknown,
    key?: IDBValidKey,
  ) {
    if (this.name === store) throw new DOMException('Storage full', 'QuotaExceededError');
    return put.call(this, value, key);
  });
}

test('failed migration after writing both documents rolls back and can restart', async () => {
  const fault = interruptWrite('meta');
  await expect(transact()).rejects.toThrow();
  expect(localStorage.getItem(DOCS_KEY)).toBe(legacy);
  fault.mockRestore();
  const db = await openDB();
  const count = db.transaction('documents').objectStore('documents').count();
  expect(
    await new Promise((resolve) => {
      count.onsuccess = () => resolve(count.result);
    }),
  ).toBe(0);
  db.close();
  expect((await transact()).docs).toEqual(original);
});

test('quota failure keeps the previous revision and retry stores exactly one snapshot', async () => {
  const base = await transact();
  const docs = [{ ...base.docs[0], title: 'Changed' }, base.docs[1]];
  const fault = interruptWrite('documents');
  await expect(transact({ base, docs })).rejects.toThrow();
  fault.mockRestore();
  expect(await transact()).toEqual(base);
  expect(await snapshots()).toHaveLength(0);
  await transact({ base, docs });
  expect((await transact()).docs).toEqual(docs);
  expect(await snapshots()).toHaveLength(1);
});

test('an older client refuses to change a library written by a newer schema', async () => {
  const base = await transact();
  const db = await openDB();
  const tx = db.transaction('meta', 'readwrite');
  tx.objectStore('meta').put(
    { epoch: base.epoch, revision: base.revision, order: original.map((d) => d.id), schemaVersion: 3 },
    'library',
  );
  await new Promise((resolve) => {
    tx.oncomplete = resolve;
  });
  db.close();
  await expect(transact()).rejects.toThrow();
  await expect(transact({ base, docs: [createBlankDoc()] })).rejects.toThrow();
  expect(await snapshots()).toHaveLength(0);
});

test('A09 mid-migration failure followed by boot() restart preserves original data and isolates single-version restore', async () => {
  let seen = 0;
  const put = IDBObjectStore.prototype.put;
  const spy = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
    this: IDBObjectStore,
    value: unknown,
    key?: IDBValidKey,
  ) {
    if (this.name === 'documents' && ++seen === 2) {
      throw new DOMException('Disk full mid-migration', 'QuotaExceededError');
    }
    return put.call(this, value, key);
  });
  await expect(transact()).rejects.toThrow();
  expect(localStorage.getItem(DOCS_KEY)).toBe(legacy);
  spy.mockRestore();

  // Restart after failure succeeds and preserves both legacy documents intact
  const { boot } = await import('../src/lib/useLibrary');
  const recovered = await boot();
  expect(recovered.docs).toEqual(original);

  // Edit doc[0] to produce a snapshot, then restore it as a copy without touching doc[0] or doc[1]
  const editedDocs = [
    { ...recovered.docs[0], title: 'One Updated', content: 'new text' },
    recovered.docs[1],
  ];
  const afterEdit = await transact({ base: recovered, docs: editedDocs });
  const hist = await snapshots();
  expect(hist.length).toBeGreaterThanOrEqual(1);
  const snapDoc = hist.find((s) => s.doc.id === recovered.docs[0].id)!.doc;
  const restoredCopy = { ...snapDoc, id: 'restored_one', title: 'Restored One' };
  const afterRestore = await transact({
    base: afterEdit,
    docs: [restoredCopy, ...afterEdit.docs],
  });
  expect(afterRestore.docs).toHaveLength(3);
  expect(afterRestore.docs.find((d) => d.id === editedDocs[0].id)).toEqual(editedDocs[0]);
  expect(afterRestore.docs.find((d) => d.id === editedDocs[1].id)).toEqual(editedDocs[1]);
  expect(afterRestore.docs.find((d) => d.id === 'restored_one')?.title).toBe('Restored One');
});
