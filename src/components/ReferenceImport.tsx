import { useState, useMemo } from 'react';
import { FileUp, ClipboardList } from 'lucide-react';
import {
  readReferenceFile,
  pastedReferences,
  sheetDefaults,
  sheetReferences,
  type ReferenceSheet,
} from '../lib/referenceImport';
import { referenceLabel } from '../lib/proposalReferences';

export function ReferenceImport({
  count,
  append,
}: {
  count: number;
  append: (entries: string[]) => void;
}) {
  const [mode, setMode] = useState<'paste' | 'file' | null>(null);
  const [text, setText] = useState('');
  const [sheets, setSheets] = useState<ReferenceSheet[]>([]);
  const [sheet, setSheet] = useState(0);
  const [header, setHeader] = useState(false);
  const [column, setColumn] = useState(-1);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState('');
  const rows = sheets[sheet]?.rows;
  function choose(data: ReferenceSheet[], index: number) {
    setSheet(index);
    const opts = sheetDefaults(data[index]?.rows ?? []);
    setHeader(opts.header);
    setColumn(opts.column);
  }
  function reset() {
    setMode(null);
    setSheets([]);
    setText('');
    setName('');
    setError('');
    setSheet(0);
  }
  async function load(file: File) {
    setBusy(true);
    setError('');
    setName(file.name);
    setSheets([]);
    try {
      const data = await readReferenceFile(file);
      if (!data[0]?.rows.length) throw Error('در فایل، ردیف قابل خواندن پیدا نشد.');
      setSheets(data);
      choose(data, 0);
      if (/\.txt$/i.test(file.name)) setHeader(false);
    } catch (e) {
      setError(
        e instanceof Error && /^[آ-ی]/.test(e.message)
          ? e.message
          : 'فایل خوانده نشد. یک فایل سالم و بدون رمز با فرمت XLSX، CSV یا TXT انتخاب کنید.',
      );
    } finally {
      setBusy(false);
    }
  }
  const entries = useMemo(
    () =>
      mode === 'paste' ? pastedReferences(text) : rows ? sheetReferences(rows, header, column) : [],
    [mode, text, rows, column, header],
  );
  const width = useMemo(() => rows?.reduce((n, r) => Math.max(n, r.length), 0) ?? 0, [rows]);
  const action =
    'inline-flex items-center gap-2 cursor-pointer text-[var(--accent)] px-2 py-1 font-semibold';
  return (
    <div className="no-print my-3 text-xs leading-6" dir="rtl">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={action}
          disabled={busy}
          aria-pressed={mode === 'paste'}
          onClick={() => setMode('paste')}
        >
          <ClipboardList size={16} />
          چسباندن فهرست منابع
        </button>
        <button
          type="button"
          className={action}
          disabled={busy}
          aria-pressed={mode === 'file'}
          onClick={() => setMode('file')}
        >
          <FileUp size={16} />
          ورود از فایل
        </button>
      </div>
      {mode && (
        <div className="mt-2 rounded-2xl border border-[var(--border)] bg-[var(--bg)] p-4 space-y-3">
          {mode === 'paste' ? (
            <label className="block">
              هر خط یک منبع است. شماره‌های قبلی مثل [1] حذف می‌شوند.
              <textarea
                dir="auto"
                aria-label="فهرست منابع"
                rows={5}
                className="block mt-2 w-full rounded-xl border border-[var(--border)] p-3 bg-[var(--bg-elevated)]"
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="فهرست را اینجا بچسبانید…"
              />
            </label>
          ) : (
            <>
              <label className="block">
                انتخاب فایل Excel (.xlsx)، CSV یا TXT
                <input
                  type="file"
                  aria-label="فایل منابع"
                  className="block w-full mt-2 file:rounded-lg file:p-2 file:bg-[var(--surface-subtle)] file:cursor-pointer"
                  accept=".csv,.xlsx,.tsv,.txt"
                  disabled={busy}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void load(file);
                  }}
                />
              </label>
              {busy && <div role="status">در حال خواندن فایل…</div>}
              {error && <div role="alert">{error}</div>}
              {rows && (
                <div className="flex flex-wrap items-center gap-3">
                  {sheets.length > 1 && (
                    <label>
                      برگه{' '}
                      <select
                        className="bg-[var(--bg-elevated)] p-2 rounded-lg"
                        value={sheet}
                        onChange={(e) => choose(sheets, Number(e.target.value))}
                      >
                        {sheets.map((s, i) => (
                          <option value={i} key={i}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  {!/\.txt$/i.test(name) && (
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={header}
                        onChange={(e) => setHeader(e.target.checked)}
                      />
                      ردیف اول عنوان ستون‌هاست
                    </label>
                  )}
                  {width > 1 && (
                    <select
                      aria-label="ستون منبع"
                      className="max-w-full bg-[var(--bg-elevated)] p-2 rounded-lg"
                      value={column}
                      onChange={(e) => setColumn(Number(e.target.value))}
                    >
                      <option value={-1}>ترکیب ستون‌های هر ردیف</option>
                      {Array.from({ length: width }, (_, i) => (
                        <option value={i} key={i}>
                          ستون {i + 1} {header ? rows[0][i]?.slice(0, 50) : ''}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}
            </>
          )}
          {!!entries.length && (
            <>
              <strong>پیش‌نمایش {entries.length.toLocaleString('fa')} منبع به ترتیب ورودی</strong>
              <ol aria-label="پیش‌نمایش منابع" className="max-h-56 overflow-y-auto list-none p-0">
                {entries.slice(0, 500).map((v, i) => (
                  <li key={i} className="flex gap-2 border-b border-[var(--border)] py-2">
                    <span dir="ltr" className="text-[var(--accent)]">
                      {referenceLabel(count + i + 1)}
                    </span>
                    <span dir="auto" className="break-words min-w-0">
                      {v}
                    </span>
                  </li>
                ))}
              </ol>
            </>
          )}
          {entries.length > 500 && <div role="alert">در هر مرحله حداکثر ۵۰۰ منبع اضافه کنید.</div>}
          {!entries.length && ((mode === 'file' && rows) || (mode === 'paste' && text)) && (
            <div>منبعی برای افزودن پیدا نشد.</div>
          )}
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              className={action + ' disabled:opacity-50'}
              disabled={busy || !entries.length || entries.length > 500}
              onClick={() => {
                append(entries);
                reset();
              }}
            >
              افزودن به انتهای فهرست
            </button>
            <button type="button" disabled={busy} className="cursor-pointer" onClick={reset}>
              انصراف
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
