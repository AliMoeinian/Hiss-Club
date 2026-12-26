import { useDialogFocus } from '../components/DialogFocus';
import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Printer, Copy, FileDown, FileText, Check } from 'lucide-react';
import type { FontFamilyId, WritingDoc } from '../types';
import { stripMarkdownForCopy } from '../lib/markdown';
import { downloadTextFile, safeFilename } from '../lib/storage';
interface ShareExportModalProps {
  open: boolean;
  onClose: () => void;
  doc: WritingDoc;
  fontFamily: FontFamilyId;
  onPrintPdf: () => void;
  onNotify: (msg: string) => void;
}

export const ShareExportModal: React.FC<ShareExportModalProps> = ({
  open,
  onClose,
  doc,
  fontFamily,
  onPrintPdf,
  onNotify,
}) => {
  useDialogFocus(open, onClose);
  const [exportingDocx, setExportingDocx] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const aliveRef = useRef(true);
  const docIdRef = useRef(doc.id);
  docIdRef.current = doc.id;
  const docTitle = doc.title.trim() || 'بدون عنوان';

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  const copyText = async (text: string, key: string, msg: string) => {
    const targetId = doc.id;
    try {
      await navigator.clipboard.writeText(text);
      if (!aliveRef.current || docIdRef.current !== targetId) return;
      setCopiedKey(key);
      onNotify(msg);
      window.setTimeout(() => {
        if (aliveRef.current) setCopiedKey(null);
      }, 2000);
    } catch {
      if (aliveRef.current && docIdRef.current === targetId) onNotify('کپی در حافظه ناموفق بود.');
    }
  };

  const handleDocx = async () => {
    const targetId = doc.id;
    const targetTitle = docTitle;
    setExportingDocx(true);
    try {
      const { exportDocToDocx } = await import('../lib/docxExport');
      const blob = await exportDocToDocx(doc, fontFamily);
      if (!aliveRef.current || docIdRef.current !== targetId) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = safeFilename(doc.title, 'docx');
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      onNotify(`فایل Word (.docx) برای «${targetTitle}» ساخته شد.`);
    } catch (err) {
      if (aliveRef.current && docIdRef.current === targetId) {
        onNotify(err instanceof Error ? err.message : 'خطا در ساخت فایل Word.');
      }
    } finally {
      if (aliveRef.current) setExportingDocx(false);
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
            onClick={onClose}
            className="no-print fixed inset-0 z-50 bg-black/30 backdrop-blur-[2px]"
          />
          <div className="no-print fixed inset-0 z-50 flex items-center justify-center p-4 pointer-events-none">
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              role="dialog"
              aria-modal="true"
              aria-label="خروجی"
              tabIndex={-1}
              className="pointer-events-auto max-h-[90dvh] overflow-y-auto w-full max-w-md rounded-3xl border border-[var(--border)] bg-[var(--bg-elevated)] p-6 shadow-2xl"
            >
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h3 className="text-base font-bold text-[var(--ink)]">خروجی نوشته</h3>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px]">
                    <span className="inline-flex items-center rounded-full bg-[var(--surface-subtle)] px-2 py-0.5 font-bold text-[var(--ink)]">
                      وضعیت: محلی (فقط روی همین دستگاه)
                    </span>
                    <span className="text-[var(--ink-muted)] truncate max-w-[180px]">«{docTitle}»</span>
                  </div>
                </div>
                <button
                  onClick={onClose}
                  className="p-1.5 rounded-lg text-[var(--ink-muted)] hover:bg-[var(--surface-hover)] cursor-pointer"
                  aria-label="بستن"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Primary Exports: DOCX + PDF */}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  disabled={exportingDocx}
                  onClick={handleDocx}
                  className="flex flex-col items-start gap-1.5 rounded-2xl border border-[var(--accent)]/40 bg-[var(--accent-soft)] hover:border-[var(--accent)] p-3.5 text-right transition-colors cursor-pointer disabled:opacity-60"
                >
                  <FileText className="w-4 h-4 text-[var(--accent)]" />
                  <span className="text-xs font-bold text-[var(--ink)]">
                    {exportingDocx ? 'در حال ساخت...' : 'خروجی Word (.docx)'}
                  </span>
                  <span className="text-[10px] text-[var(--ink-muted)]">
                    راست‌به‌چپ + عکس + جدول + پاورقی
                  </span>
                </button>

                <button
                  onClick={() => {
                    onClose();
                    onPrintPdf();
                  }}
                  className="flex flex-col items-start gap-1.5 rounded-2xl border border-[var(--border)] bg-[var(--bg)] hover:border-[var(--border-strong)] p-3.5 text-right transition-colors cursor-pointer"
                >
                  <Printer className="w-4 h-4 text-[var(--accent)]" />
                  <span className="text-xs font-bold text-[var(--ink)]">خروجی PDF (A4)</span>
                  <span className="text-[10px] text-[var(--ink-muted)]">چاپی و بدون واترمارک</span>
                </button>

                <button
                  onClick={() => {
                    const clean = [doc.title.trim(), stripMarkdownForCopy(doc.content)]
                      .filter(Boolean)
                      .join('\n\n');
                    copyText(clean, 'social', `متن مرتب «${docTitle}» برای تلگرام/وبلاگ کپی شد.`);
                  }}
                  className="col-span-2 flex items-center justify-center gap-2 rounded-2xl border border-[var(--border)] bg-[var(--bg)] hover:border-[var(--border-strong)] px-3.5 py-2.5 text-xs font-medium text-[var(--ink)] cursor-pointer"
                >
                  {copiedKey === 'social' ? (
                    <Check className="w-4 h-4 text-[var(--accent)]" />
                  ) : (
                    <Copy className="w-4 h-4 text-[var(--ink-muted)]" />
                  )}
                  کپی مرتب متن (مناسب تلگرام، وبلاگ و ایمیل)
                </button>

                <button
                  onClick={() => {
                    const md = doc.title.trim()
                      ? `# ${doc.title.trim()}\n\n${doc.content}`
                      : doc.content;
                    downloadTextFile(safeFilename(doc.title, 'md'), md, 'text/markdown;charset=utf-8');
                    onNotify('فایل Markdown دانلود شد.');
                  }}
                  className="flex items-center justify-center gap-1.5 rounded-2xl border border-[var(--border)] bg-[var(--bg)] hover:border-[var(--border-strong)] px-3.5 py-2 text-xs font-medium text-[var(--ink)] cursor-pointer"
                >
                  <FileDown className="w-3.5 h-3.5 text-[var(--ink-muted)]" />
                  دانلود .md
                </button>

                <button
                  onClick={() => {
                    const txt = [doc.title.trim(), stripMarkdownForCopy(doc.content)]
                      .filter(Boolean)
                      .join('\n\n');
                    downloadTextFile(safeFilename(doc.title, 'txt'), txt);
                    onNotify('فایل متنی دانلود شد.');
                  }}
                  className="flex items-center justify-center gap-1.5 rounded-2xl border border-[var(--border)] bg-[var(--bg)] hover:border-[var(--border-strong)] px-3.5 py-2 text-xs font-medium text-[var(--ink)] cursor-pointer"
                >
                  <FileDown className="w-3.5 h-3.5 text-[var(--ink-muted)]" />
                  دانلود .txt
                </button>
              </div>

              <p className="mt-4 text-xs leading-6">
                خروجی «{doc.title || 'بدون عنوان'}» روی دستگاه شما ساخته می‌شود. انتشار عمومی غیرفعال
                است. پاورقی‌های Word در پایان سند می‌آیند.
              </p>
            </motion.div>
          </div>
        </>
      )}
    </AnimatePresence>
  );
};
