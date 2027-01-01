import { useCallback, useEffect, useRef, useState } from 'react';
import { transact, sameDocument, type Library, type Change, snapshots } from './library';
import { downloadBackup, readBackup, documents } from './backup';
import { clearProfileAndAllData, createBlankDoc, createId, downloadTextFile, DOCS_KEY } from './storage';
import type { WritingDoc, EditorSettings } from '../types';

const journal = 'hissclub_pending_';
const signal = 'hissclub_revision';
function notify() {
  try {
    localStorage.setItem(signal, createId());
  } catch {
    /* the database is still authoritative */
  }
}
function keys() {
  return Object.keys(localStorage).filter((key) => key.startsWith(journal));
}
export async function boot() {
  let state = await transact();
  for (const key of keys()) {
    const data = localStorage.getItem(key);
    if (!data) continue;
    const change = JSON.parse(data) as Partial<Change>;
    if (!change || typeof change !== 'object' || !change.base || typeof change.base.epoch !== 'string') {
      throw Error('invalid pending journal');
    }
    if (change.base.epoch !== state.epoch) {
      localStorage.removeItem(key);
      continue;
    }
    const queued = [...(change.checkpoint ? [change.checkpoint] : []), ...(change.checkpoints ?? [])];
    state = await transact({
      base: { ...change.base, docs: documents.parse(change.base.docs) },
      docs: documents.parse(change.docs),
      checkpoints: queued.length ? documents.parse(queued) : undefined,
    });
    if (localStorage.getItem(key) === data) localStorage.removeItem(key);
    notify();
  }
  return state;
}
export function useLibrary(
  initial: Library,
  settings: EditorSettings,
  setSettings: (s: EditorSettings) => void,
) {
  const [docs, setDocs] = useState(initial.docs);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [savedAt, setSavedAt] = useState<'dirty' | 'saving' | 'saved' | 'error' | 'conflict'>('saved');
  const live = useRef(docs);
  live.current = docs;
  const base = useRef(initial);
  const stopped = useRef(false);
  const checkpoints = useRef<WritingDoc[]>([]);
  const queue = useRef(Promise.resolve(true));
  const [journalKey] = useState(() => journal + createId());
  const safeRemoveJournal = useCallback((k: string) => {
    try {
      localStorage.removeItem(k);
    } catch {
      /* ignore blocked storage */
    }
  }, []);
  const apply = useCallback((state: Library, keepConflict = false) => {
    base.current = state;
    live.current = state.docs;
    setDocs(state.docs);
    setSavedAt(keepConflict ? 'conflict' : 'saved');
    setError('');
  }, []);
  const flush = useCallback(
    (refresh = false) => {
      queue.current = queue.current.then(async () => {
        if (stopped.current) return false;
        const target = live.current;
        const dirty = target !== base.current.docs;
        if (!dirty && !refresh) return true;
        try {
          if (dirty) setSavedAt('saving');
          const before = base.current;
          const pendingCheckpoints =
            dirty && checkpoints.current.length ? [...checkpoints.current] : undefined;
          const result = await transact(
            dirty ? { base: before, docs: target, checkpoints: pendingCheckpoints } : undefined,
          );
          if (!dirty && result.epoch === before.epoch && result.revision === before.revision) {
            setError('');
            return true;
          }
          if (result.epoch !== before.epoch) {
            stopped.current = true;
            location.reload();
            return false;
          }
          if (result.conflict)
            setNotice('تغییر هم‌زمان تشخیص داده شد. فهرست نوشته‌ها و نسخه‌های قبلی را بررسی کنید.');
          if (live.current === target) {
            apply(result, result.conflict);
            if (pendingCheckpoints) checkpoints.current = [];
            safeRemoveJournal(journalKey);
          } else if (dirty) {
            // Further keystrokes were based on target, not on remote changes.
            base.current = { ...result, docs: target };
            if (pendingCheckpoints)
              checkpoints.current = checkpoints.current.slice(pendingCheckpoints.length);
            if (result.conflict) setSavedAt('conflict');
          }
          if (dirty) notify();
          return true;
        } catch {
          setSavedAt('error');
          setError('ذخیره یا همگام‌سازی انجام نشد. پیش از خروج نسخه اضطراری بگیرید.');
          return false;
        }
      });
      return queue.current;
    },
    [apply, journalKey, safeRemoveJournal],
  );
  useEffect(() => {
    if (docs === base.current.docs) return;
    setSavedAt('dirty');
    const timer = setTimeout(() => void flush(), 2500);
    return () => clearTimeout(timer);
  }, [docs, flush]);
  useEffect(() => {
    const exit = () => {
      if (stopped.current || live.current === base.current.docs) return true;
      let safe = false;
      try {
        // Keep only changed documents plus one unchanged anchor for insert/delete-only saves.
        const original = new Map(base.current.docs.map((d) => [d.id, d]));
        const wanted = new Map(live.current.map((d) => [d.id, d]));
        const anchor = live.current.find((d) => original.get(d.id) === d);
        const before = base.current.docs.filter((d) => d === anchor || wanted.get(d.id) !== d);
        const after = live.current.filter((d) => d === anchor || original.get(d.id) !== d);
        const compact = before.length && after.length;
        localStorage.setItem(
          journalKey,
          JSON.stringify({
            base: { ...base.current, docs: compact ? before : base.current.docs },
            docs: compact ? after : live.current,
            checkpoints: checkpoints.current.length ? checkpoints.current : undefined,
          }),
        );
        safe = true;
      } catch {
        setSavedAt('error');
        setError('فضا برای ذخیره اضطراری کافی نیست. پشتیبان بگیرید.');
      }
      void flush();
      return safe;
    };
    const visibility = () => {
      if (document.hidden) exit();
      else void flush(true);
    };
    const sync = (event: StorageEvent) => {
      if (event.key === signal && event.newValue?.startsWith('clear:')) {
        stopped.current = true;
        localStorage.removeItem(journalKey);
        location.reload();
      } else if (event.key === signal) void flush(true);
    };
    const leaving = (event: BeforeUnloadEvent) => {
      if (!exit()) {
        event.preventDefault();
        event.returnValue = true;
      }
    };
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('pagehide', exit);
    window.addEventListener('beforeunload', leaving);
    window.addEventListener('storage', sync);
    return () => {
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('pagehide', exit);
      window.removeEventListener('beforeunload', leaving);
      window.removeEventListener('storage', sync);
      exit();
    };
  }, [flush]);
  const backup = async () => {
    try {
      await downloadBackup(live.current, settings);
      return true;
    } catch {
      alert(
        'پشتیبان کامل ساخته نشد. تصویرها و سقف ۱۰۰ مگابایت را بررسی کنید. نسخه اضطراری متنی بدون تصویر دریافت می‌شود.',
      );
      downloadTextFile('hissclub-emergency.json', JSON.stringify(live.current), 'application/json');
      return false;
    }
  };
  async function exclusive(job: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    try {
      if (!(await flush())) return;
      await job();
    } catch {
      alert('عملیات کامل نشد. فایل، فضای ذخیره و تغییرات تب‌های دیگر را بررسی کنید.');
    } finally {
      setBusy(false);
    }
  }
  const restore = (file: File) =>
    exclusive(async () => {
      const parsed = await readBackup(file);
      const old = base.current;
      const clashes = parsed.docs.filter((d) => old.docs.some((x) => x.id === d.id)).length;
      const choice = prompt(
        'نوشته‌های فعلی: ' +
          old.docs.length +
          '، فایل: ' +
          parsed.docs.length +
          ' نوشته و ' +
          parsed.images.length +
          ' تصویر، شناسه تکراری: ' +
          clashes +
          '، تصویر در دسترس نیست: ' +
          parsed.missing +
          '\n۱ افزودن به نوشته‌ها\n۲ جایگزینی همه و تنظیمات همراه فایل\nانصراف برای لغو',
        '۱',
      );
      if (!choice || !['۱', '1', '۲', '2'].includes(choice)) return;
      const replace = ['۲', '2'].includes(choice);
      if (
        replace &&
        (!confirm(
          'همه نوشته‌های فعلی جایگزین می‌شوند. ابتدا نسخه پشتیبان دریافت کنید و از ذخیره آن مطمئن شوید.',
        ) ||
          !(await backup()) ||
          !confirm('فایل پشتیبان را دریافت کردید و جایگزینی را تأیید می‌کنید؟'))
      )
        return;
      const items = parsed.docs.map((d) => ({ ...d, id: createId() }));
      const result = await transact({
        base: old,
        docs: replace ? items : [...items, ...old.docs],
        images: parsed.images,
        replace,
        reason: 'بازیابی',
      });
      apply(result);
      notify();
      const check = await transact();
      const restored = new Map(check.docs.map((d) => [d.id, d]));
      if (!items.every((i) => sameDocument(i, restored.get(i.id)))) throw Error('verify');
      if (replace && parsed.settings) setSettings(parsed.settings);
      setNotice('بازیابی انجام شد. تعداد نوشته‌های واردشده: ' + items.length);
    });
  const clear = (reset: boolean) =>
    exclusive(async () => {
      const result = await transact({
        base: base.current,
        docs: [createBlankDoc()],
        clear: true,
        reset,
      });
      stopped.current = reset;
      apply(result);
      keys().forEach((k) => localStorage.removeItem(k));
      if (reset) clearProfileAndAllData();
      else localStorage.removeItem(DOCS_KEY);
      localStorage.setItem(signal, 'clear:' + createId());
      if (reset) location.replace('/welcome');
      else location.reload();
    });
  const history = () =>
    exclusive(async () => {
      const list = await snapshots();
      if (!list.length) {
        alert('نسخه‌ای برای بازیابی وجود ندارد.');
        return;
      }
      const pick = prompt(
        'شماره نسخه را برای بازیابی به صورت کپی وارد کنید.\n' +
          list
            .map(
              (x, i) =>
                i +
                1 +
                ' · ' +
                x.reason +
                ' · ' +
                (x.doc.title || 'بدون عنوان') +
                ' · ' +
                new Date(x.when).toLocaleString('fa'),
            )
            .join('\n'),
      );
      const item =
        list[Number((pick ?? '').replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))) - 1];
      if (!item) return;
      const copy = { ...item.doc, id: createId(), title: 'بازیابی · ' + item.doc.title };
      apply(await transact({ base: base.current, docs: [copy, ...live.current] }));
      notify();
      setNotice('نسخه انتخابی به فهرست نوشته‌ها اضافه شد.');
    });
  const dismissNotice = useCallback((msg = '') => {
    setNotice(msg);
    if (!msg) setSavedAt((s) => (s === 'conflict' ? 'saved' : s));
  }, []);
  return {
    docs,
    setDocs,
    flush,
    backup,
    restore,
    clear,
    history,
    savedAt,
    error,
    notice,
    setNotice: dismissNotice,
    busy,
    checkpoints,
  };
}
