import { StudentPicker } from './StudentPicker';
import {useDialogFocus} from '../components/DialogFocus'
import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, User, Download, Trash2, LogOut } from 'lucide-react';
import type { LocalProfile } from '../types';
import { toPersianDigits } from '../lib/persianPolish';

interface LocalAccountModalProps {
  open: boolean;
  onClose: () => void;
  profile: LocalProfile;
  noteCount: number;
  totalWords: number;
  onRename: (newName: string, degree?: LocalProfile['degree']) => void;
  onExportBackup: () => void;
  onDeleteAllNotes: () => void;
  onResetAccount: () => void;
  onOpenLanding: () => void;
}

export const LocalAccountModal: React.FC<LocalAccountModalProps> = ({
  open,
  onClose,
  profile,
  noteCount,
  totalWords,
  onRename,
  onExportBackup,
  onDeleteAllNotes,
  onResetAccount,
  onOpenLanding,
}) => {
  useDialogFocus(open,onClose)
  const [name, setName] = useState(profile.name);
  const [degree, setDegree] = useState(profile.degree);
  React.useEffect(() => {
    if (open) { setName(profile.name); setDegree(profile.degree); }
  }, [open, profile]);
  const [confirmDeleteAll, setConfirmDeleteAll] = useState(false);

  const handleSaveName = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = name.trim();
    if (!clean) return;
    onRename(clean, degree);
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
            onClick={() => {
              setConfirmDeleteAll(false);
              onClose();
            }}
            className="no-print fixed inset-0 z-50 bg-black/30 backdrop-blur-[2px]"
          />
          <div className="no-print fixed inset-0 z-50 flex items-center justify-center p-4 pointer-events-none">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96 }}
              role="dialog" aria-modal="true" aria-label="حساب محلی" tabIndex={-1} className="pointer-events-auto w-full max-w-sm max-h-[90dvh] overflow-y-auto rounded-3xl border border-[var(--border)] bg-[var(--bg-elevated)] p-6 shadow-2xl"
            >
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-sm font-bold text-[var(--ink)] flex items-center gap-2">
                  <User className="w-4 h-4 text-[var(--accent)]" />
                  حساب محلی روی مرورگر
                </h3>
                <button
                  onClick={() => {
                    setConfirmDeleteAll(false);
                    onClose();
                  }}
                  className="p-1.5 rounded-lg hover:bg-[var(--surface-hover)] text-[var(--ink-muted)] cursor-pointer"
                >
                  <X aria-label="بستن" className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2.5 mb-4 persian-nums">
                <div className="rounded-2xl bg-[var(--surface-subtle)] p-3 text-center">
                  <div className="text-lg font-bold text-[var(--ink)]">{toPersianDigits(noteCount)}</div>
                  <div className="text-[10px] text-[var(--ink-muted)]">نوشته ذخیره‌شده</div>
                </div>
                <div className="rounded-2xl bg-[var(--surface-subtle)] p-3 text-center">
                  <div className="text-lg font-bold text-[var(--ink)]">{toPersianDigits(totalWords)}</div>
                  <div className="text-[10px] text-[var(--ink-muted)]">مجموع کلمات</div>
                </div>
              </div>

              <form onSubmit={handleSaveName} className="space-y-2 mb-5">
                <StudentPicker value={degree} onChange={setDegree} />
                {(degree || profile.degree) && <p className="text-xs text-[var(--ink-muted)]">تغییر مقطع یا لغو عضویت، قالب پیش‌نویس‌های قبلی را تغییر نمی‌دهد.</p>}
                <label className="text-[11px] font-semibold text-[var(--ink-muted)] block">
                  نام نمایشی (فقط روی همین مرورگر)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={name}
                    maxLength={32}
                    onChange={(e) => setName(e.target.value)}
                    className="flex-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs text-[var(--ink)] outline-none focus:ring-1 focus:ring-[var(--accent)]"
                  />
                  <button
                    type="submit"
                    className="rounded-xl bg-[var(--ink)] text-[var(--bg)] px-4 py-2 text-xs font-bold cursor-pointer"
                  >
                    ذخیره
                  </button>
                </div>
              </form>

              <div className="space-y-2 pt-4 border-t border-[var(--border)]">
                <button
                  onClick={() => {
                    onClose();
                    onOpenLanding();
                  }}
                  className="w-full flex items-center gap-2 rounded-xl bg-[var(--surface-subtle)] hover:bg-[var(--surface-hover)] px-3.5 py-2.5 text-xs font-medium text-[var(--ink)] cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5 text-[var(--accent)]" />
                  خروج به صفحه اصلی (نوشته‌ها ذخیره می‌مانند)
                </button>

                <button
                  onClick={onExportBackup}
                  className="w-full flex items-center gap-2 rounded-xl bg-[var(--surface-subtle)] hover:bg-[var(--surface-hover)] px-3.5 py-2.5 text-xs font-medium text-[var(--ink)] cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-[var(--ink-muted)]" />
                  دانلود بکاپ کامل (JSON)
                </button>

                {!confirmDeleteAll ? (
                  <button
                    onClick={() => setConfirmDeleteAll(true)}
                    className="w-full flex items-center gap-2 rounded-xl border border-[#b84032]/25 hover:bg-[#b84032]/8 px-3.5 py-2.5 text-xs font-medium text-[#b84032] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    حذف همه نوشته‌ها
                  </button>
                ) : (
                  <div className="rounded-xl border border-[#b84032]/35 bg-[#b84032]/8 p-3 space-y-2">
                    <p className="text-[11px] text-[#8f2a1f] font-medium">
                      مطمئن هستید؟ نوشته‌ها، سوابق و تصاویر این مرورگر پاک می‌شوند. ابتدا پشتیبان بگیرید.
                    </p>
                    <div className="flex gap-2">
                      <button
                        onClick={() => {
                          onDeleteAllNotes();
                          setConfirmDeleteAll(false);
                          onClose();
                        }}
                        className="flex-1 rounded-lg bg-[#b84032] text-white py-1.5 text-[11px] font-bold cursor-pointer"
                      >
                        بله، همه را پاک کن
                      </button>
                      <button
                        onClick={() => setConfirmDeleteAll(false)}
                        className="rounded-lg bg-[var(--bg)] px-3 py-1.5 text-[11px] text-[var(--ink-muted)] cursor-pointer"
                      >
                        انصراف
                      </button>
                    </div>
                  </div>
                )}

                <button
                  onClick={() => {
                    if (window.confirm('نام، نوشته‌ها، تصویرها، سوابق و تنظیمات این مرورگر پاک شوند؟ فایل‌های دانلودی یا انتشارهای قبلی حذف نمی‌شوند. این عمل قابل برگشت نیست.')) {
                      onResetAccount();
                      onClose();
                    }
                  }}
                  className="w-full flex items-center gap-2 rounded-xl hover:bg-[#b84032]/8 px-3.5 py-2 text-[11px] text-[#b84032]/85 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  بازنشانی کامل حساب محلی (حذف همه داده‌ها)
                </button>
              </div>
            </motion.div>
          </div>
        </>
      )}
    </AnimatePresence>
  );
};
