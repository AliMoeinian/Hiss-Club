import { openDB } from './imageStore';
import { documents } from './backup';
import { createId, DOCS_KEY, initialDocs } from './storage';
import type { WritingDoc, StoredImage } from '../types';

export type Library = { docs: WritingDoc[]; epoch: string; revision: number };
type Snapshot = { doc: WritingDoc; when: number; reason: string };
type Meta = Omit<Library, 'docs'> & {
  order: string[];
  schemaVersion?: number;
  migratedFromLegacy?: boolean;
};
// Schema parsing and journal recovery can reorder properties or omit undefined optionals.
function sameData(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) || Array.isArray(b))
    return (
      Array.isArray(a) &&
      Array.isArray(b) &&
      a.length === b.length &&
      a.every((v, i) => sameData(v, b[i]))
    );
  const left = a as Record<string, unknown>,
    right = b as Record<string, unknown>;
  for (const k of Object.keys(left)) if (!sameData(left[k], right[k])) return false;
  return Object.keys(right).every((k) => right[k] === undefined || Object.hasOwn(left, k));
}
export const sameDocument = (a?: WritingDoc, b?: WritingDoc) => sameData(a, b);
const byId = (docs: WritingDoc[]) => new Map(docs.map((d) => [d.id, d]));

// Only apply the delta from this tab. Concurrent edits never silently replace another version.
export function reconcile(base: WritingDoc[], desired: WritingDoc[], current: WritingDoc[]) {
  const before = byId(base),
    next = byId(desired),
    result = byId(current);
  let conflict = false;
  for (const id of new Set([...before.keys(), ...next.keys()])) {
    const old = before.get(id),
      change = next.get(id),
      live = result.get(id);
    if (sameDocument(old, change) || sameDocument(live, change)) continue;
    if (!sameDocument(live, old)) {
      conflict = true;
      if (change) {
        const copy = { ...change, id: createId(), title: 'نسخه هم‌زمان · ' + change.title };
        result.set(copy.id, copy);
      }
    } else if (change) result.set(id, change);
    else result.delete(id);
  }
  const order = new Set([...desired.map((d) => d.id), ...result.keys()]);
  const docs = [...order].flatMap((id) => result.get(id) ?? []);
  if (!docs.length) throw Error('empty');
  return { docs, conflict };
}

export type Change = {
  base: Library;
  docs: WritingDoc[];
  reason?: string;
  images?: StoredImage[];
  replace?: boolean;
  clear?: boolean;
  reset?: boolean;
  checkpoint?: WritingDoc;
  checkpoints?: WritingDoc[];
};
export async function transact(change?: Change): Promise<Library & { conflict: boolean }> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['documents', 'history', 'images', 'meta'], 'readwrite');
    db.close();
    const store = tx.objectStore('documents'),
      meta = tx.objectStore('meta'),
      history = tx.objectStore('history');
    let output: Library & { conflict: boolean };
    tx.onabort = () => reject(tx.error ?? Error('تغییر هم‌زمان یا داده نامعتبر'));
    tx.oncomplete = () => resolve(output);
    const query = meta.get('library');
    query.onsuccess = () => {
      const state = query.result as Meta | undefined;
      if (state && change && state.epoch !== change.base.epoch) {
        tx.abort();
        return;
      }
      const all = store.getAll();
      all.onsuccess = () => {
        try {
          if (state && (state.schemaVersion ?? 1) > 2) throw Error('unsupported schema');
          const raw = state ? null : localStorage.getItem(DOCS_KEY);
          const current = byId(all.result);
          const live = state
            ? state.order.map((id) => current.get(id)!)
            : raw === null
              ? initialDocs()
              : documents.parse(JSON.parse(raw));
          if ((state && live.length !== current.size) || !live.length || live.some((d) => !d))
            throw Error('missing');
          if (state && !change) documents.parse(live);
          let epoch = state?.epoch ?? createId(),
            revision = state?.revision ?? 0;
          let docs = live,
            conflict = false;
          if (change) {
            if (
              change.base.epoch !== epoch ||
              ((change.replace || change.clear) && change.base.revision !== revision)
            )
              throw Error('stale');
            if (change.clear) {
              for (const name of ['documents', 'history', 'images', 'meta'])
                tx.objectStore(name).clear();
              epoch = createId();
              docs = change.docs;
            } else {
              if (change.replace) docs = change.docs;
              else ({ docs, conflict } = reconcile(change.base.docs, change.docs, live));
              for (const image of change.images ?? []) tx.objectStore('images').add(image);
              const queuedCheckpoints = [
                ...(change.checkpoint ? [change.checkpoint] : []),
                ...(change.checkpoints ?? []),
              ];
              const checkpointIds = new Set(queuedCheckpoints.map((cp) => cp.id));
              for (const cp of queuedCheckpoints) {
                history.add(
                  { doc: cp, when: Date.now(), reason: 'پیش از اصلاح فارسی' },
                  Date.now() + '-' + createId(),
                );
              }
              const next = byId(docs);
              for (const old of live) {
                if (!next.has(old.id)) store.delete(old.id);
                if (!sameDocument(old, next.get(old.id)) && !checkpointIds.has(old.id)) {
                  history.add(
                    {
                      doc: old,
                      when: Date.now(),
                      reason: change.reason || (!next.has(old.id) ? 'حذف' : 'نسخه قبلی'),
                    },
                    Date.now() + '-' + createId(),
                  );
                }
              }
              const keys = history.getAllKeys();
              keys.onsuccess = () => keys.result.slice(0, -50).forEach((k) => history.delete(k));
            }
            revision++;
          }
          if (change || !state) {
            if (!docs.length) throw Error('empty');
            if (!change?.reset) {
              const migratedFromLegacy = !state ? raw !== null : Boolean(state.migratedFromLegacy);
              for (const d of docs)
                if (change?.clear || !sameDocument(current.get(d.id), d)) store.put(d, d.id);
              meta.put(
                {
                  epoch,
                  revision,
                  order: docs.map((d) => d.id),
                  schemaVersion: 2,
                  migratedFromLegacy,
                },
                'library',
              );
            }
          }
          output = { docs, epoch, revision, conflict };
        } catch {
          tx.abort();
        }
      };
    };
  });
}

export async function snapshots(): Promise<Snapshot[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const q = db.transaction('history').objectStore('history').getAll();
    db.close();
    q.onsuccess = () => resolve(q.result.reverse());
    q.onerror = () => reject(q.error);
  });
}
