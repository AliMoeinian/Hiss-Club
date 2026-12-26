import {useDialogFocus} from '../components/DialogFocus'
import React, { useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, ImagePlus, Plus, Trash2, BookMarked, Table2, Quote } from 'lucide-react';
import { saveImageFile } from '../lib/imageStore';
import { toPersianDigits } from '../lib/persianPolish';
import type { ParsedTable, ReferenceEntry, TableStyle } from '../types';

/* ============================================================================
   1. Image Insert Modal (local IndexedDB storage + visual figure caption)
   ============================================================================ */
interface ImageInsertModalProps {
  open: boolean;
  onClose: () => void;
  onInsert: (src: string, caption: string, captionPosition: 'top' | 'bottom') => void;
}

export const ImageInsertModal: React.FC<ImageInsertModalProps> = ({
  open,
  onClose,
  onInsert,
}) => {
  useDialogFocus(open,onClose)
  const fileRef = useRef<HTMLInputElement>(null);
  const [caption, setCaption] = useState('');
  const [captionPos, setCaptionPos] = useState<'top' | 'bottom'>('bottom');
  const [preview, setPreview] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const handleFile = (f: File | null) => {
    if (!f) return;
    if(f.size>12*1024*1024 || !['image/png','image/jpeg','image/webp'].includes(f.type)) {
      setErr('تصویر PNG، JPEG یا WebP تا ۱۲ مگابایت انتخاب کنید.');
      return;
    }
    setErr(null);
    setSelectedFile(f);
    const reader = new FileReader();
    reader.onload = () => setPreview(String(reader.result));
    reader.readAsDataURL(f);
  };

  const resetAndClose = () => {
    setCaption('');
    setPreview(null);
    setSelectedFile(null);
    setErr(null);
    onClose();
  };

  const handleConfirm = async () => {
    if (!selectedFile) {
      setErr('ابتدا یک تصویر انتخاب کنید.');
      return;
    }
    setBusy(true);
    try {
      const id=document.getElementById('workspace')?.dataset.doc
      const saved = await saveImageFile(selectedFile);
      if(!id || document.getElementById('workspace')?.dataset.doc!==id)return
      onInsert(`hiss-img:${saved.id}`, caption.trim(), captionPos);
      resetAndClose();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'ذخیره تصویر ناموفق بود.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={resetAndClose}
            className="no-print fixed inset-0 z-50 bg-black/30 backdrop-blur-[2px]"
          />
          <div className="no-print fixed inset-0 z-50 flex items-center justify-center p-4 pointer-events-none">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96 }}
              role="dialog" aria-modal="true" aria-label="درج تصویر" tabIndex={-1} className="pointer-events-auto w-full max-w-md rounded-3xl border border-[var(--border)] bg-[var(--bg-elevated)] p-6 shadow-2xl"
            >
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-sm font-bold text-[var(--ink)] flex items-center gap-2">
                  <ImagePlus className="w-4 h-4 text-[var(--accent)]" />
                  درج تصویر و زیرنویس (کپشن)
                </h3>
                <button onClick={resetAndClose} className="p-1.5 rounded-lg hover:bg-[var(--surface-hover)] text-[var(--ink-muted)] cursor-pointer" aria-label="بستن">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div
                onClick={() => fileRef.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  handleFile(e.dataTransfer.files?.[0] || null);
                }}
                className="rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg)] p-4 text-center cursor-pointer hover:border-[var(--accent)] transition-colors"
              >
                {preview ? (
                  <img src={preview} alt="" className="max-h-48 mx-auto rounded-xl object-contain" />
                ) : (
                  <div className="py-8 text-xs text-[var(--ink-muted)]">
                    تصویر را اینجا رها کنید یا برای انتخاب کلیک کنید
                    <div className="text-[10px] opacity-75 mt-1">
                      کاملاً داخل مرورگر ذخیره می‌شود (بدون آپلود)
                    </div>
                  </div>
                )}
              </div>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => handleFile(e.target.files?.[0] || null)}
              />

              <label className="block mt-4">
                <span className="text-[11px] font-semibold text-[var(--ink-muted)] block mb-1.5">
                  شماره و توضیح تصویر (کپشن شکل)
                </span>
                <input
                  type="text"
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  placeholder="مثلاً: نمودار رشد تمرکز در ساعات اولیه صبح"
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-xs text-[var(--ink)] focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
                />
              </label>

              <div className="mt-3 flex items-center justify-between text-[11px]">
                <span className="text-[var(--ink-muted)] font-medium">محل شماره و توضیح:</span>
                <div className="inline-flex rounded-xl bg-[var(--surface-subtle)] p-0.5">
                  <button
                    type="button"
                    onClick={() => setCaptionPos('bottom')}
                    className={`rounded-lg px-3 py-1 font-bold cursor-pointer ${
                      captionPos === 'bottom' ? 'bg-[var(--bg-elevated)] text-[var(--ink)] shadow-sm' : 'text-[var(--ink-muted)]'
                    }`}
                  >
                    زیر تصویر
                  </button>
                  <button
                    type="button"
                    onClick={() => setCaptionPos('top')}
                    className={`rounded-lg px-3 py-1 font-bold cursor-pointer ${
                      captionPos === 'top' ? 'bg-[var(--bg-elevated)] text-[var(--ink)] shadow-sm' : 'text-[var(--ink-muted)]'
                    }`}
                  >
                    بالای تصویر
                  </button>
                </div>
              </div>

              {err && <p className="mt-2 text-[11px] text-[#b84032]">{err}</p>}

              <div className="mt-5 flex justify-end gap-2">
                <button
                  onClick={resetAndClose}
                  className="rounded-xl px-4 py-2 text-xs text-[var(--ink-muted)] hover:bg-[var(--surface-hover)] cursor-pointer"
                >
                  انصراف
                </button>
                <button
                  disabled={busy || !selectedFile}
                  onClick={handleConfirm}
                  className="rounded-xl bg-[var(--ink)] text-[var(--bg)] px-5 py-2 text-xs font-bold hover:opacity-90 disabled:opacity-45 cursor-pointer"
                >
                  {busy ? 'در حال افزودن...' : 'درج تصویر'}
                </button>
              </div>
            </motion.div>
          </div>
        </>
      )}
    </AnimatePresence>
  );
};

/* ============================================================================
   2. Footnote Insert Modal (Persian superscript in body -> LTR English footer!)
   ============================================================================ */
interface FootnoteInsertModalProps {
  open: boolean;
  nextNumber: number;
  onClose: () => void;
  onInsert: (noteText: string) => void;
}

export const FootnoteInsertModal: React.FC<FootnoteInsertModalProps> = ({
  open,
  nextNumber,
  onClose,
  onInsert,
}) => {
  useDialogFocus(open,onClose)
  const [text, setText] = useState('');

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    onInsert(text.trim());
    setText('');
    onClose();
  };

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="no-print fixed inset-0 z-50 bg-black/30 backdrop-blur-[2px]"
          />
          <div className="no-print fixed inset-0 z-50 flex items-center justify-center p-4 pointer-events-none">
            <motion.form
              onSubmit={handleAdd}
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96 }}
              role="dialog" aria-modal="true" aria-label="درج پاورقی" tabIndex={-1} className="pointer-events-auto w-full max-w-md rounded-3xl border border-[var(--border)] bg-[var(--bg-elevated)] p-6 shadow-2xl"
            >
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-bold text-[var(--ink)] flex items-center gap-2">
                  <BookMarked className="w-4 h-4 text-[var(--accent)]" />
                  افزودن پاورقی (Footnote)
                </h3>
                <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-[var(--surface-hover)] text-[var(--ink-muted)] cursor-pointer" aria-label="بستن">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="rounded-xl bg-[var(--surface-subtle)] px-3 py-2 text-[11px] text-[var(--ink-muted)] leading-5 mb-3">
                کنار کلمه به صورت بالانویس فارسی (<strong className="text-[var(--accent)]">{toPersianDigits(nextNumber)}</strong>) و در پایین صفحه از سمت چپ با عدد انگلیسی (<strong className="text-[var(--ink)]" dir="ltr">{nextNumber}.</strong>) نمایش داده می‌شود.
              </div>

              <textarea
                rows={3}
                autoFocus
                dir="auto"
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Example: Vaswani et al., Attention Is All You Need (2017)"
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-xs leading-6 text-[var(--ink)] focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
              />

              <div className="mt-4 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl px-4 py-2 text-xs text-[var(--ink-muted)] hover:bg-[var(--surface-hover)] cursor-pointer"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  disabled={!text.trim()}
                  className="rounded-xl bg-[var(--ink)] text-[var(--bg)] px-5 py-2 text-xs font-bold disabled:opacity-45 cursor-pointer"
                >
                  درج پاورقی
                </button>
              </div>
            </motion.form>
          </div>
        </>
      )}
    </AnimatePresence>
  );
};

/* ============================================================================
   3. Table Builder Modal (Creates REAL live visual table block!)
   ============================================================================ */
interface TableInsertModalProps {
  open: boolean;
  onClose: () => void;
  onInsert: (table: ParsedTable) => void;
}

const TABLE_STYLES: Array<{ id: TableStyle; label: string }> = [
  { id: 'latex', label: 'علمی (LaTeX)' },
  { id: 'normal', label: 'عادی' },
  { id: 'zebra', label: 'راه‌راه' },
  { id: 'minimal', label: 'مینیمال' },
  { id: 'editorial', label: 'سرتیتر تیره' },
];

export const TableInsertModal: React.FC<TableInsertModalProps> = ({
  open,
  onClose,
  onInsert,
}) => {
  useDialogFocus(open,onClose)
  const [style, setStyle] = useState<TableStyle>('latex');
  const [caption, setCaption] = useState('');
  const [captionPos, setCaptionPos] = useState<'top' | 'bottom'>('top');
  const [headers, setHeaders] = useState<string[]>(['معیار', 'روش سنتی', 'هیس‌کلاب']);
  const [rows, setRows] = useState<string[][]>([
    ['تمرکز بصری', 'متوسط', 'عالی'],
    ['نیم‌فاصله‌ساز', 'ندارد', 'هوشمند'],
  ]);

  const addCol = () => {
    if (headers.length >= 6) return;
    setHeaders((h) => [...h, `ستون ${toPersianDigits(h.length + 1)}`]);
    setRows((rs) => rs.map((r) => [...r, '']));
  };

  const removeCol = (idx: number) => {
    if (headers.length <= 2) return;
    setHeaders((h) => h.filter((_, i) => i !== idx));
    setRows((rs) => rs.map((r) => r.filter((_, i) => i !== idx)));
  };

  const addRow = () => {
    setRows((rs) => [...rs, headers.map(() => '')]);
  };

  const removeRow = (rIdx: number) => {
    if (rows.length <= 1) return;
    setRows((rs) => rs.filter((_, i) => i !== rIdx));
  };

  const handleInsert = () => {
    onInsert({
      style,
      caption: caption.trim(),
      captionPosition: captionPos,
      headers: headers.map((h) => h.trim() || 'ستون'),
      rows: rows.map((r) => headers.map((_, i) => (r[i] || '').trim())),
      aligns: headers.map(() => 'right'),
    });
    onClose();
  };

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="no-print fixed inset-0 z-50 bg-black/30 backdrop-blur-[2px]"
          />
          <div className="no-print fixed inset-0 z-50 flex items-center justify-center p-4 pointer-events-none">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96 }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  const tag = (e.target as HTMLElement).tagName;
                  if (tag === 'INPUT') {
                    e.preventDefault();
                    handleInsert();
                  }
                }
              }}
              role="dialog" aria-modal="true" aria-label="درج جدول" tabIndex={-1} className="pointer-events-auto w-full max-w-2xl rounded-3xl border border-[var(--border)] bg-[var(--bg-elevated)] p-6 shadow-2xl max-h-[88vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-sm font-bold text-[var(--ink)] flex items-center gap-2">
                  <Table2 className="w-4 h-4 text-[var(--accent)]" />
                  درج جدول تعاملی (عادی یا LaTeX Booktabs)
                </h3>
                <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-[var(--surface-hover)] text-[var(--ink-muted)] cursor-pointer" aria-label="بستن">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5 rounded-2xl bg-[var(--surface-subtle)] p-1 mb-4">
                {TABLE_STYLES.map((ts) => (
                  <button
                    key={ts.id}
                    type="button"
                    onClick={() => setStyle(ts.id)}
                    className={`flex-1 min-w-[78px] rounded-xl py-1.5 px-2 text-[11px] font-bold transition-all cursor-pointer ${
                      style === ts.id
                        ? 'bg-[var(--bg-elevated)] text-[var(--ink)] shadow-sm'
                        : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                    }`}
                  >
                    {ts.label}
                  </button>
                ))}
              </div>

              <div className="mb-3 flex flex-col sm:flex-row sm:items-end gap-2">
                <label className="block flex-1">
                  <span className="text-[11px] font-semibold text-[var(--ink-muted)] block mb-1">
                    عنوان جدول (اختیاری)
                  </span>
                  <input
                    type="text"
                    value={caption}
                    onChange={(e) => setCaption(e.target.value)}
                    placeholder="مثلاً: مقایسه سرعت و کیفیت خروجی‌ها"
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs text-[var(--ink)] focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
                  />
                </label>
                <div className="inline-flex rounded-xl bg-[var(--surface-subtle)] p-0.5 text-[11px] shrink-0 self-start sm:self-end">
                  <button
                    type="button"
                    onClick={() => setCaptionPos('top')}
                    className={`rounded-lg px-2.5 py-1.5 font-bold cursor-pointer ${
                      captionPos === 'top' ? 'bg-[var(--bg-elevated)] text-[var(--ink)] shadow-sm' : 'text-[var(--ink-muted)]'
                    }`}
                  >
                    بالای جدول
                  </button>
                  <button
                    type="button"
                    onClick={() => setCaptionPos('bottom')}
                    className={`rounded-lg px-2.5 py-1.5 font-bold cursor-pointer ${
                      captionPos === 'bottom' ? 'bg-[var(--bg-elevated)] text-[var(--ink)] shadow-sm' : 'text-[var(--ink-muted)]'
                    }`}
                  >
                    زیر جدول
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto pb-2">
                <table
                  className={`w-full text-xs border-collapse transition-all ${
                    style === 'latex'
                      ? 'border-t-2 border-b-2 border-[var(--ink)]'
                      : style === 'normal'
                      ? 'border border-[var(--border-strong)]'
                      : ''
                  }`}
                >
                  <thead>
                    <tr
                      className={
                        style === 'latex'
                          ? 'border-b border-[var(--ink)]'
                          : style === 'editorial'
                          ? 'bg-[var(--ink)] text-[var(--bg)]'
                          : style === 'minimal'
                          ? 'border-b-2 border-[var(--accent)]'
                          : 'bg-[var(--surface-subtle)] border-b border-[var(--border-strong)]'
                      }
                    >
                      {headers.map((h, cIdx) => (
                        <th
                          key={cIdx}
                          className={`p-1.5 relative group ${
                            style === 'normal' ? 'border-l border-[var(--border)] last:border-l-0' : ''
                          }`}
                        >
                          <input
                            value={h}
                            onChange={(e) =>
                              setHeaders((prev) =>
                                prev.map((x, i) => (i === cIdx ? e.target.value : x)),
                              )
                            }
                            className={`w-full bg-transparent text-right font-bold px-2 py-1 outline-none rounded ${
                              style === 'editorial'
                                ? 'text-[var(--bg)]'
                                : 'text-[var(--ink)] focus:bg-[var(--surface-subtle)]'
                            }`}
                          />
                          {headers.length > 2 && (
                            <button
                              onClick={() => removeCol(cIdx)}
                              title="حذف ستون"
                              className="absolute top-1 left-1 opacity-0 group-hover:opacity-100 text-[#b84032] p-0.5 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </th>
                      ))}
                      <th className="w-8" />
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r, rIdx) => (
                      <tr
                        key={rIdx}
                        className={`${
                          style === 'normal' || style === 'minimal' || style === 'editorial'
                            ? 'border-b border-[var(--border)] last:border-b-0'
                            : ''
                        } ${style === 'zebra' && rIdx % 2 === 1 ? 'bg-[var(--surface-subtle)]' : ''}`}
                      >
                        {headers.map((_, cIdx) => (
                          <td
                            key={cIdx}
                            className={`p-1.5 ${
                              style === 'normal' ? 'border-l border-[var(--border)] last:border-l-0' : ''
                            }`}
                          >
                            <input
                              value={r[cIdx] || ''}
                              onChange={(e) =>
                                setRows((prev) =>
                                  prev.map((row, ri) =>
                                    ri === rIdx
                                      ? row.map((cell, ci) => (ci === cIdx ? e.target.value : cell))
                                      : row,
                                  ),
                                )
                              }
                              placeholder="..."
                              className="w-full bg-transparent px-2 py-1 outline-none focus:bg-[var(--surface-subtle)] rounded"
                            />
                          </td>
                        ))}
                        <td className="text-center">
                          {rows.length > 1 && (
                            <button
                              onClick={() => removeRow(rIdx)}
                              title="حذف سطر"
                              className="text-[var(--ink-muted)] hover:text-[#b84032] p-1 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex gap-2">
                  <button
                    onClick={addRow}
                    className="inline-flex items-center gap-1 rounded-xl bg-[var(--surface-subtle)] hover:bg-[var(--surface-hover)] px-3 py-1.5 text-[11px] font-medium cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    سطر جدید
                  </button>
                  <button
                    onClick={addCol}
                    className="inline-flex items-center gap-1 rounded-xl bg-[var(--surface-subtle)] hover:bg-[var(--surface-hover)] px-3 py-1.5 text-[11px] font-medium cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    ستون جدید
                  </button>
                </div>

                <div className="flex gap-2">
                  <button
                    onClick={onClose}
                    className="rounded-xl px-4 py-2 text-xs text-[var(--ink-muted)] hover:bg-[var(--surface-hover)] cursor-pointer"
                  >
                    انصراف
                  </button>
                  <button
                    onClick={handleInsert}
                    className="rounded-xl bg-[var(--ink)] text-[var(--bg)] px-5 py-2 text-xs font-bold cursor-pointer"
                  >
                    درج جدول در صفحه
                  </button>
                </div>
              </div>

              <p className="mt-3 text-[10px] text-[var(--ink-muted)]">
                با زدن <strong>Enter</strong> در هر خانه، جدول مستقیم درج می‌شود. پس از درج می‌توانید هر سلول را ویرایش، سطر/ستون اضافه یا نوع جدول را عوض کنید.
              </p>
            </motion.div>
          </div>
        </>
      )}
    </AnimatePresence>
  );
};

/* ============================================================================
   4. Reference / Citation Modal (Article Mode: pick existing OR add new!)
   ============================================================================ */
interface ReferenceInsertModalProps {
  open: boolean;
  references: ReferenceEntry[];
  onClose: () => void;
  onSelectExisting: (refId: string) => void;
  onAddNew: (refText: string) => void;
}

export const ReferenceInsertModal: React.FC<ReferenceInsertModalProps> = ({
  open,
  references,
  onClose,
  onSelectExisting,
  onAddNew,
}) => {
  useDialogFocus(open,onClose)
  const [rawText, setRawText] = useState('');
  const [author, setAuthor] = useState('');
  const [year, setYear] = useState('');
  const [title, setTitle] = useState('');
  const [venue, setVenue] = useState('');
  const [tab, setTab] = useState<'new' | 'pick'>(references.length > 0 ? 'pick' : 'new');

  const composedText = () => {
    if (rawText.trim()) return rawText.trim();
    const parts: string[] = [];
    if (author.trim()) parts.push(author.trim());
    if (year.trim()) parts.push(`(${year.trim()})`);
    if (title.trim()) parts.push(`«${title.trim()}»`);
    if (venue.trim()) parts.push(venue.trim());
    return parts.join('، ');
  };

  const resetAndClose = () => {
    setRawText('');
    setAuthor('');
    setYear('');
    setTitle('');
    setVenue('');
    onClose();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const final = composedText();
    if (!final) return;
    onAddNew(final);
    resetAndClose();
  };

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={resetAndClose}
            className="no-print fixed inset-0 z-50 bg-black/30 backdrop-blur-[2px]"
          />
          <div className="no-print fixed inset-0 z-50 flex items-center justify-center p-4 pointer-events-none">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96 }}
              role="dialog" aria-modal="true" aria-label="درج منبع" tabIndex={-1} className="pointer-events-auto w-full max-w-lg rounded-3xl border border-[var(--border)] bg-[var(--bg-elevated)] p-6 shadow-2xl max-h-[85vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-sm font-bold text-[var(--ink)] flex items-center gap-2">
                  <Quote className="w-4 h-4 text-[var(--accent)]" />
                  درج ارجاع و منبع درون‌متنی [۱]
                </h3>
                <button onClick={resetAndClose} className="p-1.5 rounded-lg hover:bg-[var(--surface-hover)] text-[var(--ink-muted)] cursor-pointer" aria-label="بستن">
                  <X className="w-4 h-4" />
                </button>
              </div>

              {references.length > 0 && (
                <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-[var(--surface-subtle)] p-1 mb-4">
                  <button
                    onClick={() => setTab('pick')}
                    className={`rounded-xl py-2 text-xs font-bold cursor-pointer ${
                      tab === 'pick' ? 'bg-[var(--bg-elevated)] text-[var(--ink)] shadow-sm' : 'text-[var(--ink-muted)]'
                    }`}
                  >
                    انتخاب از منابع موجود ({toPersianDigits(references.length)})
                  </button>
                  <button
                    onClick={() => setTab('new')}
                    className={`rounded-xl py-2 text-xs font-bold cursor-pointer ${
                      tab === 'new' ? 'bg-[var(--bg-elevated)] text-[var(--ink)] shadow-sm' : 'text-[var(--ink-muted)]'
                    }`}
                  >
                    افزودن منبع جدید
                  </button>
                </div>
              )}

              {tab === 'pick' && references.length > 0 ? (
                <div className="space-y-1.5 max-h-72 overflow-y-auto">
                  {references.map((r, idx) => (
                    <button
                      key={r.id}
                      onClick={() => {
                        onSelectExisting(r.id);
                        resetAndClose();
                      }}
                      className="w-full text-right rounded-2xl border border-[var(--border)] bg-[var(--bg)] hover:border-[var(--accent)] p-3 flex items-baseline gap-2.5 transition-colors cursor-pointer"
                    >
                      <span className="font-bold text-xs text-[var(--accent)] shrink-0">
                        [{toPersianDigits(idx + 1)}]
                      </span>
                      <span dir="auto" className="text-xs text-[var(--ink)] leading-6 flex-1">
                        {r.text}
                      </span>
                    </button>
                  ))}
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="text"
                      value={author}
                      onChange={(e) => setAuthor(e.target.value)}
                      placeholder="نویسنده (مثلاً: رضایی)"
                      className="sm:col-span-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
                    />
                    <input
                      type="text"
                      value={year}
                      onChange={(e) => setYear(e.target.value)}
                      placeholder="سال (۱۴۰۳)"
                      className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
                    />
                  </div>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="عنوان کتاب یا مقاله"
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
                  />
                  <input
                    type="text"
                    value={venue}
                    onChange={(e) => setVenue(e.target.value)}
                    placeholder="نشریه / ناشر / دانشگاه (اختیاری)"
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
                  />

                  <div className="text-[10px] text-[var(--ink-muted)] text-center py-0.5">
                    — یا کل متن رفرنس آماده را یک‌جا پیست کنید —
                  </div>

                  <textarea
                    rows={2}
                    dir="auto"
                    value={rawText}
                    onChange={(e) => setRawText(e.target.value)}
                    placeholder="متن کامل منبع فارسی یا انگلیسی..."
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs leading-6 focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
                  />

                  <div className="flex items-center justify-between pt-1">
                    <span className="text-[10px] text-[var(--ink-muted)]">
                      شماره داخل متن به‌صورت <strong>[{toPersianDigits(references.length + 1)}]</strong> قرار می‌گیرد.
                    </span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={resetAndClose}
                        className="rounded-xl px-4 py-2 text-xs text-[var(--ink-muted)] hover:bg-[var(--surface-hover)] cursor-pointer"
                      >
                        انصراف
                      </button>
                      <button
                        type="submit"
                        disabled={!composedText()}
                        className="rounded-xl bg-[var(--ink)] text-[var(--bg)] px-5 py-2 text-xs font-bold disabled:opacity-45 cursor-pointer"
                      >
                        افزودن و ارجاع
                      </button>
                    </div>
                  </div>
                </form>
              )}
            </motion.div>
          </div>
        </>
      )}
    </AnimatePresence>
  );
};
