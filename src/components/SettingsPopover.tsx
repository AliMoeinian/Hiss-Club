import {useDialogFocus} from '../components/DialogFocus'
import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import type { DigitStyle, EditorSettings, FontScale, MeasureWidth, PaperStyle, PaperTheme } from '../types';
import { PERSIAN_FONTS } from '../lib/fonts';
import { toPersianDigits } from '../lib/persianPolish';

interface SettingsPopoverProps {
  open: boolean;
  onClose: () => void;
  settings: EditorSettings;
  onChange: (patch: Partial<EditorSettings>) => void;
  wordGoal: number;
  onWordGoalChange: (n: number) => void;
}

const THEMES: Array<{ id: PaperTheme; label: string; swatch: string; ring: string }> = [
  { id: 'cream', label: 'کرم', swatch: '#F8F4EC', ring: '#B85D32' },
  { id: 'sepia', label: 'سپیا', swatch: '#F1E5CD', ring: '#8E4B20' },
  { id: 'sage', label: 'مریم‌گلی', swatch: '#E9F0EC', ring: '#2F6653' },
  { id: 'sky', label: 'آبی آرام', swatch: '#EAF1F8', ring: '#275888' },
  { id: 'blush', label: 'گلبهی', swatch: '#F8EEEA', ring: '#9B4448' },
  { id: 'paper', label: 'سفید', swatch: '#FFFFFF', ring: '#18181B' },
  { id: 'night', label: 'شب', swatch: '#151614', ring: '#DFA54E' },
  { id: 'slate', label: 'ذغالی', swatch: '#18202C', ring: '#68A4E8' },
];

const PAPER_STYLES: Array<{ id: PaperStyle; label: string; swatchClass: string }> = [
  { id: 'plain', label: 'ساده', swatchClass: 'paper-swatch-plain' },
  { id: 'lined', label: 'خط‌دار', swatchClass: 'paper-swatch-lined' },
  { id: 'notebook', label: 'دفتر', swatchClass: 'paper-swatch-notebook' },
  { id: 'dotted', label: 'نقطه‌چین', swatchClass: 'paper-swatch-dotted' },
  { id: 'grid', label: 'شطرنجی', swatchClass: 'paper-swatch-grid' },
  { id: 'kraft', label: 'بافت‌دار', swatchClass: 'paper-swatch-kraft' },
];

export const SettingsPopover: React.FC<SettingsPopoverProps> = ({
  open,
  onClose,
  settings,
  onChange,
  wordGoal,
  onWordGoalChange,
}) => {
  useDialogFocus(open,onClose)
  return (
    <AnimatePresence>
      {open && (
        <>
          <div onClick={onClose} className="no-print fixed inset-0 z-30" />
          <motion.div
            initial={{ opacity: 0, y: -8, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.96 }}
            transition={{ duration: 0.16 }}
            role="dialog" aria-modal="true" aria-label="تنظیمات" tabIndex={-1} className="no-print fixed top-14 left-4 sm:left-6 z-40 w-[290px] max-h-[82vh] overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--bg-elevated)] p-4 shadow-xl space-y-4"
          >
            <button className="text-xs underline" onClick={onClose}>بستن تنظیمات</button>
            <div>
              <div className="text-[11px] font-semibold text-[var(--ink-muted)] mb-2">
                رنگ کاغذ
              </div>
              <div className="grid grid-cols-4 gap-2">
                {THEMES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    aria-pressed={settings.theme === t.id}
                    onClick={() => onChange({ theme: t.id })}
                    className="flex flex-col items-center gap-1 cursor-pointer"
                  >
                    <span
                      style={{
                        backgroundColor: t.swatch,
                        borderColor: settings.theme === t.id ? t.ring : 'var(--border-strong)',
                        borderWidth: settings.theme === t.id ? 2 : 1,
                      }}
                      className="w-9 h-9 rounded-full shadow-inner transition-transform hover:scale-105"
                    />
                    <span
                      className={`text-[10px] ${
                        settings.theme === t.id
                          ? 'text-[var(--ink)] font-bold'
                          : 'text-[var(--ink-muted)]'
                      }`}
                    >
                      {t.label}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* Tactile Stationery Paper Style */}
            <div>
              <div className="text-[11px] font-semibold text-[var(--ink-muted)] mb-2">
                حالت کاغذ
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {PAPER_STYLES.map((ps) => {
                  const active = (settings.paperStyle || 'plain') === ps.id;
                  return (
                    <button
                      key={ps.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onChange({ paperStyle: ps.id })}
                      className={`flex flex-col items-center gap-1 rounded-xl p-1.5 border transition-all cursor-pointer ${
                        active
                          ? 'bg-[var(--accent-soft)] border-[var(--accent)]/60 text-[var(--ink)]'
                          : 'bg-[var(--bg)] border-[var(--border)] text-[var(--ink-muted)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`w-full h-7 rounded-md border border-[var(--border)] ${ps.swatchClass}`}
                      />
                      <span className={`text-[10px] ${active ? 'font-bold text-[var(--ink)]' : ''}`}>
                        {ps.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Famous Persian Font Picker */}
            <div>
              <div className="text-[11px] font-semibold text-[var(--ink-muted)] mb-1.5">
                فونت نوشتار
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <p className="col-span-2 text-[11px] leading-5">بی‌نازنین، بی‌زر و بی‌تیتر باید روی دستگاه نصب باشند. در غیر این صورت فونت جایگزین نمایش داده می‌شود.</p>
                {PERSIAN_FONTS.map((f) => {
                  const active = settings.fontFamily === f.id;
                  return (
                    <button
                      key={f.id}
                      onClick={() => onChange({ fontFamily: f.id })}
                      className={`rounded-xl px-2.5 py-2 text-right border transition-all cursor-pointer ${
                        active
                          ? 'bg-[var(--accent-soft)] border-[var(--accent)]/50 text-[var(--ink)]'
                          : 'bg-[var(--bg)] border-[var(--border)] text-[var(--ink-muted)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <div
                        className="text-sm font-semibold leading-tight"
                        style={{ fontFamily: f.cssFamily }}
                      >
                        {f.labelFa}
                      </div>
                      <div className="text-[9.5px] opacity-75 mt-0.5">{f.subtitleFa}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Font Scale */}
            <div>
              <div className="text-[11px] font-semibold text-[var(--ink-muted)] mb-1.5">
                اندازه متن
              </div>
              <div className="grid grid-cols-4 gap-1 rounded-xl bg-[var(--surface-subtle)] p-1">
                {(
                  [
                    ['sm', 'ریز'],
                    ['md', 'معمولی'],
                    ['lg', 'بزرگ'],
                    ['xl', 'درشت'],
                  ] as Array<[FontScale, string]>
                ).map(([id, label]) => (
                  <button
                    key={id}
                    onClick={() => onChange({ fontScale: id })}
                    className={`rounded-lg py-1.5 text-[11px] transition-all cursor-pointer ${
                      settings.fontScale === id
                        ? 'bg-[var(--bg-elevated)] text-[var(--ink)] font-bold shadow-sm'
                        : 'text-[var(--ink-muted)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Line Measure */}
            <div>
              <div className="text-[11px] font-semibold text-[var(--ink-muted)] mb-1.5">
                عرض ستون
              </div>
              <div className="grid grid-cols-3 gap-1 rounded-xl bg-[var(--surface-subtle)] p-1">
                {(
                  [
                    ['narrow', 'باریک'],
                    ['comfortable', 'راحت'],
                    ['wide', 'پهن'],
                  ] as Array<[MeasureWidth, string]>
                ).map(([id, label]) => (
                  <button
                    key={id}
                    onClick={() => onChange({ measureWidth: id })}
                    className={`rounded-lg py-1.5 text-[11px] transition-all cursor-pointer ${
                      settings.measureWidth === id
                        ? 'bg-[var(--bg-elevated)] text-[var(--ink)] font-bold shadow-sm'
                        : 'text-[var(--ink-muted)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Digit style for Polish */}
            <div>
              <div className="text-[11px] font-semibold text-[var(--ink-muted)] mb-1.5">
                اعداد هنگام اصلاح فارسی
              </div>
              <div className="grid grid-cols-3 gap-1 rounded-xl bg-[var(--surface-subtle)] p-1">
                {(
                  [
                    ['fa', 'فارسی'],
                    ['en', 'انگلیسی'],
                    ['keep', 'ثابت'],
                  ] as Array<[DigitStyle, string]>
                ).map(([id, label]) => (
                  <button
                    key={id}
                    onClick={() => onChange({ digitStyle: id })}
                    className={`rounded-lg py-1.5 text-[11px] transition-all cursor-pointer ${
                      settings.digitStyle === id
                        ? 'bg-[var(--bg-elevated)] text-[var(--ink)] font-bold shadow-sm'
                        : 'text-[var(--ink-muted)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Local Smart Spellcheck */}
            <div className="pt-3 border-t border-[var(--border)] space-y-2">
              <div className="text-[11px] font-semibold text-[var(--ink-muted)]">
                غلط‌یاب هوشمند محلی
              </div>
              <label className="flex items-center justify-between text-xs text-[var(--ink)] cursor-pointer">
                <span>غلط‌یاب زنده</span>
                <input
                  type="checkbox"
                  checked={Boolean(settings.spellcheck)}
                  onChange={(e) => onChange({ spellcheck: e.target.checked })}
                  className="w-4 h-4 accent-[var(--accent)] cursor-pointer"
                />
              </label>
              <label
                className={`flex items-center justify-between text-xs cursor-pointer ${
                  settings.spellcheck ? 'text-[var(--ink)]' : 'text-[var(--ink-muted)] opacity-60'
                }`}
              >
                <span>تشخیص محاوره (اختیاری)</span>
                <input
                  type="checkbox"
                  disabled={!settings.spellcheck}
                  checked={Boolean(settings.spellcheckInformal)}
                  onChange={(e) => onChange({ spellcheckInformal: e.target.checked })}
                  className="w-4 h-4 accent-[var(--accent)] cursor-pointer"
                />
              </label>
              <p className="text-[10px] leading-4 text-[var(--ink-muted)]">
                کاملاً آفلاین — فقط هنگام روشن‌شدن بارگذاری می‌شود و روی هر ۹ فونت کار می‌کند.
              </p>
            </div>

            {/* Word goal */}
            <div>
              <div className="flex items-center justify-between text-[11px] mb-1">
                <span className="font-semibold text-[var(--ink-muted)]">هدف کلمه این نوشته</span>
                <span className="font-bold text-[var(--ink)] persian-nums">
                  {toPersianDigits(wordGoal)}
                </span>
              </div>
              <input
                type="range"
                min={100}
                max={3000}
                step={50}
                value={wordGoal}
                onChange={(e) => onWordGoalChange(Number(e.target.value))}
                className="w-full accent-[var(--accent)] cursor-pointer"
              />
            </div>

            {/* Keyboard shortcuts hint */}
            <div className="pt-3 border-t border-[var(--border)] space-y-1 text-[10px] text-[var(--ink-muted)]" dir="rtl">
              <div className="flex justify-between">
                <span>حالت سکون</span>
                <kbd dir="ltr" className="opacity-80">Ctrl+Shift+F</kbd>
              </div>
              <div className="flex justify-between">
                <span>ماشین‌تحریر</span>
                <kbd dir="ltr" className="opacity-80">Ctrl+Shift+T</kbd>
              </div>
              <div className="flex justify-between">
                <span>اصلاح فارسی</span>
                <kbd dir="ltr" className="opacity-80">Ctrl+Shift+P</kbd>
              </div>
              <div className="flex justify-between">
                <span>غلط‌یاب زنده</span>
                <kbd dir="ltr" className="opacity-80">Ctrl+Shift+S</kbd>
              </div>
              <div className="flex justify-between">
                <span>پیش‌نمایش / نوشتن</span>
                <kbd dir="ltr" className="opacity-80">Ctrl+Enter</kbd>
              </div>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
};
