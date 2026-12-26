import {useDialogFocus} from '../components/DialogFocus'
import React, { useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X,
  Plus,
  Search,
  Pin,
  Trash2,
  Download,
  Upload,
  Copy,
  FileText,
} from 'lucide-react';
import type { WritingDoc } from '../types';
import { countWords, toPersianDigits } from '../lib/persianPolish';

interface DocumentsDrawerProps {
  open: boolean;
  onClose: () => void;
  docs: WritingDoc[];
  activeId: string;
  onSelect: (id: string) => void;
  onCreate: () => void;
  onTogglePin: (id: string) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
  onHistory:()=>void;
  onExportBackup: () => void;
  onImportBackup: (file: File) => void;
}

function formatShortDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat('fa-IR', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return '';
  }
}

export const DocumentsDrawer: React.FC<DocumentsDrawerProps> = ({
  open,
  onClose,
  docs,
  activeId,
  onSelect,
  onCreate,
  onTogglePin,
  onDuplicate,
  onDelete,
  onHistory,
  onExportBackup,
  onImportBackup,
}) => {
  useDialogFocus(open,onClose)
  const [query, setQuery] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => {
    if(!open)return []
    const q = query.trim().toLowerCase();
    const sorted = [...docs].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });
    if (!q) return sorted;
    return sorted.filter(
      (d) =>
        d.title.toLowerCase().includes(q) ||
        d.content.toLowerCase().includes(q),
    );
  }, [docs, query,open]);

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="no-print fixed inset-0 z-40 bg-black/20 backdrop-blur-[1.5px]"
          />
          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 320, damping: 32 }}
            role="dialog" aria-modal="true" aria-label="نوشته‌های من" tabIndex={-1} className="hiss-drawer no-print fixed inset-y-0 right-0 z-50 h-[100dvh] w-full max-w-[330px] flex flex-col border-l border-[var(--border)] bg-[var(--bg-elevated)] shadow-2xl"
          >
            {/* Header */}
            <div className="shrink-0 px-5 h-16 flex items-center justify-between border-b border-[var(--border)]">
              <span className="text-sm font-bold text-[var(--ink)]">نوشته‌های من</span>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => {
                    onCreate();
                    onClose();
                  }}
                  title="نوشته جدید"
                  className="p-2 rounded-lg text-[var(--ink)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                </button>
                <button
                  onClick={onClose}
                  title="بستن"
                  className="p-2 rounded-lg text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
                 aria-label="بستن">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Search */}
            <div className="shrink-0 px-4 py-3 border-b border-[var(--border)]">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[var(--ink-muted)] absolute right-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="جستجو در نوشته‌ها..."
                  className="w-full rounded-xl bg-[var(--surface-subtle)] pr-9 pl-3 py-2 text-xs text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
                />
              </div>
            </div>

            {/* Doc list */}
            <div className="flex-1 min-h-0 overflow-y-auto px-3 py-3 space-y-1.5">
              {filtered.length === 0 ? (
                <div className="py-12 text-center text-xs text-[var(--ink-muted)]">
                  نوشته‌ای پیدا نشد.
                </div>
              ) : (
                filtered.map((doc) => {
                  const isActive = doc.id === activeId;
                  const words = countWords(doc.content);
                  const preview = doc.content
                    .replace(/\{\{\/?font(?::[\w-]+)?\}\}/g, '')
                    .replace(/:::[^\n]*/g, ' ')
                    .replace(/\[\^[^\]]+\]:?[^\n]*/g, ' ')
                    .replace(/\[@[^\]]+\]:?[^\n]*/g, ' ')
                    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
                    .replace(/\|[-:\s|]+\|/g, ' ')
                    .replace(/[#>*_`~|]+/g, ' ')
                    .replace(/\s+/g, ' ')
                    .trim()
                    .slice(0, 68);
                  return (
                    <div
                      key={doc.id} tabIndex={0}
                      onKeyDown={event=>{
                        if(event.key==='Enter'&&event.target===event.currentTarget){onSelect(doc.id);onClose()}
                      }}
                      onClick={() => {
                        onSelect(doc.id);
                        onClose();
                      }}
                      className={`group rounded-2xl p-3 cursor-pointer border transition-all ${
                        isActive
                          ? 'bg-[var(--accent-soft)] border-[var(--accent)]/30'
                          : 'bg-transparent border-transparent hover:bg-[var(--surface-subtle)]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex items-center gap-1.5">
                          {doc.pinned ? (
                            <Pin className="w-3 h-3 shrink-0 text-[var(--accent)]" />
                          ) : (
                            <FileText className="w-3 h-3 shrink-0 text-[var(--ink-muted)] opacity-60" />
                          )}
                          <h4 className="text-xs font-bold text-[var(--ink)] truncate">
                            {doc.title.trim() || 'بدون عنوان'}
                          </h4>
                        </div>
                        <div
                          className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            onClick={() => onTogglePin(doc.id)}
                            title={doc.pinned ? 'برداشتن پین' : 'پین کردن'}
                            className="p-1 rounded hover:bg-[var(--surface-hover)] text-[var(--ink-muted)] cursor-pointer"
                          >
                            <Pin className="w-3 h-3" />
                          </button>
                          <button
                            onClick={() => onDuplicate(doc.id)}
                            title="تکثیر"
                            className="p-1 rounded hover:bg-[var(--surface-hover)] text-[var(--ink-muted)] cursor-pointer"
                          >
                            <Copy className="w-3 h-3" />
                          </button>
                          {docs.length > 1 && (
                            <button
                              onClick={() => {
                                if (window.confirm('این نوشته حذف شود؟')) onDelete(doc.id);
                              }}
                              title="حذف"
                              className="p-1 rounded hover:bg-[var(--surface-hover)] text-[#b84032] cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>
                      {preview && (
                        <p className="text-[11px] leading-5 text-[var(--ink-muted)] mt-1 line-clamp-2">
                          {preview}
                        </p>
                      )}
                      <div className="mt-2 flex items-center justify-between text-[10px] text-[var(--ink-muted)] opacity-80 persian-nums">
                        <span>{toPersianDigits(words)} کلمه</span>
                        <span>{formatShortDate(doc.updatedAt)}</span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <button className="shrink-0 text-xs p-3 underline cursor-pointer" onClick={onHistory}>بازیابی نسخه‌های قبلی و نوشته‌های حذف‌شده</button>
            <div className="shrink-0 p-3 border-t border-[var(--border)] flex items-center gap-2">
              <button
                onClick={onExportBackup}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--surface-subtle)] hover:bg-[var(--surface-hover)] text-[var(--ink)] py-2 text-[11px] font-medium transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                بکاپ JSON
              </button>
              <button
                onClick={() => fileRef.current?.click()}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--surface-subtle)] hover:bg-[var(--surface-hover)] text-[var(--ink)] py-2 text-[11px] font-medium transition-colors cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                بازیابی
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="application/json"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) onImportBackup(f);
                  e.target.value = '';
                }}
              />
            </div>
            <div className="shrink-0 px-4 pb-3 text-[10px] text-[var(--ink-muted)] text-center">
              همه نوشته‌ها فقط در مرورگر شما ذخیره می‌شوند.
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
};
