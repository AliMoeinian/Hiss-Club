import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, SpellCheck2, Check, EyeOff, Loader2, Sparkles } from 'lucide-react';
import { useDialogFocus } from './DialogFocus';
import type { SpellIssue, SpellIssueKind } from '../lib/spellcheck';
import { toPersianDigits } from '../lib/persianPolish';

interface SpellcheckPanelProps {
  open: boolean;
  onClose: () => void;
  enabled: boolean;
  informalMode: boolean;
  modeLabel: string;
  onToggleEnabled: (next: boolean) => void;
  onToggleInformal: (next: boolean) => void;
  issues: SpellIssue[];
  loading: boolean;
  error: string;
  ignoredWords: string[];
  onApplyFix: (issue: SpellIssue, replacement: string) => void;
  onApplyAllSafe: () => void;
  onJumpToIssue: (issue: SpellIssue) => void;
  onIgnoreWord: (word: string) => void;
  onRemoveIgnoredWord: (word: string) => void;
  onClearIgnored: () => void;
}

const BADGE_CLASS: Record<SpellIssueKind, string> = {
  spelling: 'hiss-spell-badge-error',
  phonetic: 'hiss-spell-badge-error',
  typo: 'hiss-spell-badge-error',
  halfspace: 'hiss-spell-badge-halfspace',
  arabic: 'hiss-spell-badge-arabic',
  context: 'hiss-spell-badge-context',
  informal: 'hiss-spell-badge-informal',
};

export const SpellcheckPanel: React.FC<SpellcheckPanelProps> = ({
  open,
  onClose,
  enabled,
  informalMode,
  modeLabel,
  onToggleEnabled,
  onToggleInformal,
  issues,
  loading,
  error,
  ignoredWords,
  onApplyFix,
  onApplyAllSafe,
  onJumpToIssue,
  onIgnoreWord,
  onRemoveIgnoredWord,
  onClearIgnored,
}) => {
  useDialogFocus(open, onClose);

  const safeFixCount = issues.filter(
    (i) =>
      (i.kind === 'spelling' || i.kind === 'arabic' || i.kind === 'halfspace' || i.kind === 'context') &&
      i.suggestions.length === 1,
  ).length;

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="no-print fixed inset-0 z-40 bg-black/15 backdrop-blur-[1px]"
          />
          <motion.aside
            initial={{ x: '-100%' }}
            animate={{ x: 0 }}
            exit={{ x: '-100%' }}
            transition={{ type: 'spring', stiffness: 320, damping: 32 }}
            role="dialog"
            aria-modal="true"
            aria-label="غلط‌یاب هوشمند محلی"
            tabIndex={-1}
            className="hiss-drawer no-print fixed inset-y-0 left-0 z-50 h-[100dvh] w-full max-w-[350px] flex flex-col border-r border-[var(--border)] bg-[var(--bg-elevated)] shadow-2xl"
          >
            {/* Header */}
            <div className="shrink-0 px-5 h-16 flex items-center justify-between border-b border-[var(--border)]">
              <div className="flex items-center gap-2 min-w-0">
                <SpellCheck2 className="w-4 h-4 shrink-0 text-[var(--accent)]" />
                <span className="text-sm font-bold text-[var(--ink)] truncate">غلط‌یاب هوشمند محلی</span>
                {enabled && !loading && (
                  <span className="persian-nums shrink-0 rounded-full bg-[var(--surface-subtle)] px-2 py-0.5 text-[10px] font-bold text-[var(--ink-muted)]">
                    {toPersianDigits(issues.length)}
                  </span>
                )}
                {enabled && loading && issues.length > 0 && (
                  <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin text-[var(--accent)]" aria-label="در حال به‌روزرسانی" />
                )}
              </div>
              <button
                onClick={onClose}
                title="بستن"
                aria-label="بستن"
                className="p-2 rounded-lg text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Toggles */}
            <div className="shrink-0 p-4 border-b border-[var(--border)] space-y-2.5 bg-[var(--bg)]/40">
              <div className="flex items-center justify-between text-[10.5px] text-[var(--ink-muted)]">
                <span>محدوده بررسی: <strong className="text-[var(--ink)]">{modeLabel}</strong></span>
                <kbd dir="ltr" className="opacity-75 text-[10px]">Ctrl+Shift+S</kbd>
              </div>
              <label className="flex items-center justify-between gap-3 text-xs font-semibold text-[var(--ink)] cursor-pointer">
                <span>فعال‌سازی غلط‌یاب زنده</span>
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={(e) => onToggleEnabled(e.target.checked)}
                  className="w-4 h-4 accent-[var(--accent)] cursor-pointer"
                />
              </label>
              <label
                className={`flex items-center justify-between gap-3 text-xs cursor-pointer ${
                  enabled ? 'text-[var(--ink)]' : 'text-[var(--ink-muted)] opacity-60'
                }`}
              >
                <span>تشخیص محاوره (مثل «میخام ← می‌خواهم»)</span>
                <input
                  type="checkbox"
                  disabled={!enabled}
                  checked={informalMode}
                  onChange={(e) => onToggleInformal(e.target.checked)}
                  className="w-4 h-4 accent-[var(--accent)] cursor-pointer"
                />
              </label>
              <p className="text-[10.5px] leading-5 text-[var(--ink-muted)]">
                کاملاً آفلاین و محلی — متن شما از مرورگر خارج نمی‌شود و فایل‌های واژه‌نامه فقط پس از روشن‌شدن بارگذاری می‌شوند.
                {modeLabel.includes('پروپوزال') && ' در فرم پروپوزال، با کلیک روی هر مورد به همان فیلد می‌روید (فهرست منابع و جدول زمان‌بندی بررسی نمی‌شوند).'}
              </p>
              {enabled && safeFixCount > 1 && (
                <button
                  type="button"
                  onClick={onApplyAllSafe}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--ink)] text-[var(--bg)] py-2 text-xs font-bold hover:opacity-90 transition-opacity cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span className="persian-nums">اصلاح {toPersianDigits(safeFixCount)} مورد مطمئن</span>
                </button>
              )}
            </div>

            {/* Issues List */}
            <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2">
              {!enabled ? (
                <div className="py-12 px-4 text-center text-xs leading-6 text-[var(--ink-muted)]">
                  برای بررسی غلط‌های املایی، هم‌آوا (مثل «حزور ← حضور»)، نیم‌فاصله و حروف عربی در متن، مقاله و پروپوزال، غلط‌یاب زنده را روشن کنید.
                </div>
              ) : error ? (
                <div role="alert" className="hiss-spell-badge-error rounded-2xl border border-[#c0392b]/30 p-3 text-xs">
                  {error}
                </div>
              ) : loading && issues.length === 0 ? (
                <div className="py-12 flex flex-col items-center gap-2 text-xs text-[var(--ink-muted)]">
                  <Loader2 className="w-5 h-5 animate-spin text-[var(--accent)]" />
                  <span>در حال بارگذاری واژه‌نامه محلی…</span>
                </div>
              ) : issues.length === 0 ? (
                <div className="py-12 px-4 text-center space-y-2">
                  <Check className="w-6 h-6 mx-auto text-[#2f6653]" />
                  <p className="text-xs font-semibold text-[var(--ink)]">موردی پیدا نشد</p>
                  <p className="text-[11px] text-[var(--ink-muted)] leading-5">
                    نبودِ علامت به معنای بی‌نقص بودن کامل دستور زبان نیست؛ فقط خطای املایی یا قاعده‌مندی دیده نشد.
                  </p>
                </div>
              ) : (
                issues.map((issue) => (
                  <div
                    key={issue.id}
                    className="rounded-2xl border border-[var(--border)] bg-[var(--bg)] p-3 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onJumpToIssue(issue)}
                        className="min-w-0 text-right group cursor-pointer"
                        title="رفتن به محل واژه"
                      >
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${BADGE_CLASS[issue.kind]}`}>
                            {issue.label}
                          </span>
                          {issue.blockLabel && (
                            <span className="text-[10px] text-[var(--ink-muted)] truncate max-w-[155px]">
                              {issue.blockLabel}
                            </span>
                          )}
                        </div>
                        <div className="mt-1 text-sm font-bold text-[var(--ink)] group-hover:text-[var(--accent)] transition-colors break-words">
                          «{issue.word}»
                        </div>
                        {issue.context && (
                          <div className="mt-0.5 text-[10.5px] leading-5 text-[var(--ink-muted)] line-clamp-2">
                            {issue.context}
                          </div>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => onIgnoreWord(issue.word)}
                        title="نادیده‌گرفتن برای این سند"
                        aria-label={`نادیده‌گرفتن ${issue.word}`}
                        className="shrink-0 p-1.5 rounded-lg text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
                      >
                        <EyeOff className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    {issue.suggestions.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {issue.suggestions.map((sug) => (
                          <button
                            key={sug}
                            type="button"
                            onClick={() => onApplyFix(issue, sug)}
                            className="rounded-full border border-[var(--accent)]/35 bg-[var(--accent-soft)] hover:bg-[var(--accent)] hover:text-[var(--bg)] px-2.5 py-1 text-xs font-semibold text-[var(--ink)] transition-colors cursor-pointer"
                          >
                            {sug}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[10.5px] text-[var(--ink-muted)]">
                        پیشنهاد قطعی موجود نیست — متن را دستی بازبینی کنید.
                      </p>
                    )}
                  </div>
                ))
              )}
            </div>

            {/* Footer */}
            <div className="shrink-0 px-4 py-3 border-t border-[var(--border)] space-y-2 text-[10px] text-[var(--ink-muted)]">
              {ignoredWords.length > 0 && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="persian-nums">
                      {toPersianDigits(ignoredWords.length)} واژه نادیده گرفته شده
                    </span>
                    <button
                      type="button"
                      onClick={onClearIgnored}
                      className="underline hover:text-[var(--ink)] cursor-pointer"
                    >
                      بازنشانی همه
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1 max-h-16 overflow-y-auto">
                    {ignoredWords.map((w) => (
                      <button
                        key={w}
                        type="button"
                        onClick={() => onRemoveIgnoredWord(w)}
                        title={`بازگرداندن «${w}» به بررسی`}
                        aria-label={`حذف ${w} از لیست نادیده‌گرفته‌ها`}
                        className="inline-flex items-center gap-1 rounded-full bg-[var(--surface-subtle)] hover:bg-[var(--surface-hover)] px-2 py-0.5 text-[10px] text-[var(--ink)] cursor-pointer"
                      >
                        <span>{w}</span>
                        <X className="w-2.5 h-2.5 opacity-70" />
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <div className="text-center leading-4 opacity-85">
                مبتنی بر قواعد{' '}
                <a
                  href="https://github.com/mallahyari/ghalatyab"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline"
                >
                  Ghalatyab
                </a>{' '}
                و واژه‌نامه{' '}
                <a
                  href="https://github.com/roshan-research/hazm"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline"
                >
                  Hazm
                </a>{' '}
                (اجرای کاملاً محلی)
              </div>
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
};
