import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X,
  Printer,
  Copy,
  FileDown,
  FileText,
  Link2,
  Check,
  ExternalLink,
} from 'lucide-react';
import type { FontFamilyId, PaperTheme, WritingDoc } from '../types';
import { stripMarkdownForCopy } from '../lib/markdown';
import { downloadTextFile, safeFilename } from '../lib/storage';
import { isShareLive, publishQuietNote } from '../lib/shareApi';
import { exportDocToDocx } from '../lib/docxExport';

interface ShareExportModalProps {
  open: boolean;
  onClose: () => void;
  doc: WritingDoc;
  theme: PaperTheme;
  fontFamily: FontFamilyId;
  onPrintPdf: () => void;
  onPublished: (slug: string) => void;
  onNotify: (msg: string) => void;
}

export const ShareExportModal: React.FC<ShareExportModalProps> = ({
  open,
  onClose,
  doc,
  theme,
  fontFamily,
  onPrintPdf,
  onPublished,
  onNotify,
}) => {
  const [publishing, setPublishing] = useState(false);
  const [exportingDocx, setExportingDocx] = useState(false);
  const [shareUrl, setShareUrl] = useState<string | null>(
    doc.publishedSlug ? `${window.location.origin}/p/${doc.publishedSlug}` : null,
  );
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const copyText = async (text: string, key: string, msg: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      onNotify(msg);
      window.setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      onNotify('کپی در حافظه ناموفق بود.');
    }
  };

  const handleDocx = async () => {
    setExportingDocx(true);
    try {
      const blob = await exportDocToDocx(doc, fontFamily);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = safeFilename(doc.title, 'docx');
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      onNotify('فایل Word (.docx) با موفقیت ساخته شد.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'خطا در ساخت فایل Word.');
    } finally {
      setExportingDocx(false);
    }
  };

  const handlePublish = async () => {
    if (!doc.content.trim()) {
      setError('اول کمی بنویسید تا قابل انتشار باشد.');
      return;
    }
    setError(null);
    setPublishing(true);
    try {
      const res = await publishQuietNote({
        title: doc.title,
        content: doc.content,
        theme,
      });
      setShareUrl(res.url);
      onPublished(res.slug);
      onNotify('لینک انتشار ساکت آماده شد.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'انتشار ناموفق بود.');
    } finally {
      setPublishing(false);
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
              className="pointer-events-auto w-full max-w-md rounded-3xl border border-[var(--border)] bg-[var(--bg-elevated)] p-6 shadow-2xl"
            >
              <div className="flex items-center justify-between mb-5">
                <h3 className="text-base font-bold text-[var(--ink)]">
                  خروجی و انتشار ساکت
                </h3>
                <button
                  onClick={onClose}
                  className="p-1.5 rounded-lg text-[var(--ink-muted)] hover:bg-[var(--surface-hover)] cursor-pointer"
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
                    window.setTimeout(onPrintPdf, 180);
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
                    copyText(clean, 'social', 'متن مرتب برای تلگرام/وبلاگ کپی شد.');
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

              {/* Quiet Share Link */}
              <div className="mt-5 pt-5 border-t border-[var(--border)]">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold text-[var(--ink)] flex items-center gap-1.5">
                    <Link2 className="w-3.5 h-3.5 text-[var(--accent)]" />
                    لینک انتشار ساکت (فقط‌خواندنی)
                  </span>
                  {!isShareLive && (
                    <span className="text-[10px] text-[var(--ink-muted)]">پیش‌نمایش محلی</span>
                  )}
                </div>

                {shareUrl ? (
                  <div className="flex items-center gap-1.5">
                    <input
                      readOnly
                      dir="ltr"
                      value={shareUrl}
                      className="flex-1 text-left text-[11px] rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-[var(--ink)]"
                    />
                    <button
                      onClick={() => copyText(shareUrl, 'link', 'لینک کپی شد.')}
                      className="p-2 rounded-xl bg-[var(--ink)] text-[var(--bg)] cursor-pointer"
                      title="کپی لینک"
                    >
                      {copiedKey === 'link' ? (
                        <Check className="w-4 h-4" />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                    </button>
                    <a
                      href={shareUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="p-2 rounded-xl border border-[var(--border)] text-[var(--ink)] hover:bg-[var(--surface-hover)]"
                      title="مشاهده صفحه"
                    >
                      <ExternalLink className="w-4 h-4" />
                    </a>
                  </div>
                ) : (
                  <button
                    disabled={publishing}
                    onClick={handlePublish}
                    className="w-full rounded-xl bg-[var(--ink)] text-[var(--bg)] py-2.5 text-xs font-bold hover:opacity-90 transition-opacity disabled:opacity-50 cursor-pointer"
                  >
                    {publishing ? 'در حال ساخت لینک...' : 'ساخت لینک انتشار ساکت'}
                  </button>
                )}

                {error && <p className="mt-2 text-[11px] text-[#b84032]">{error}</p>}
              </div>
            </motion.div>
          </div>
        </>
      )}
    </AnimatePresence>
  );
};
