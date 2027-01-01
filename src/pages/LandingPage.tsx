import { StudentPicker } from '../components/StudentPicker';
import { loadProfile } from '../lib/storage';
import type { Degree } from '../types';
import {useDialogFocus} from '../components/DialogFocus'
import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowLeft,
  Sparkles,
  ShieldCheck,
  HardDrive,
  FileText,
  Focus,
  ArrowUpDown,
  Table2,
  BookMarked,
  Check,
  SpellCheck2,
  RotateCcw,
} from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { PERSIAN_FONTS } from '../lib/fonts';
import { toPersianDigits } from '../lib/persianPolish';

interface LandingPageProps {
  existingName?: string | null;
  onEnter: (name: string, degree?: Degree) => void;
}

const TYPEWRITER_LINES = [
  'سکوت، بهترین هم‌اتاقیِ کلمات است.',
  'تایپ کردن می‌تواند یکی از آرام‌ترین لذت‌ها باشد.',
  'بدون چت، بدون تبلیغ؛ فقط تو و کاغذت.',
  'مقاله، پایان‌نامه و یادداشت‌هایت، تمیز و ماندگار.',
];

/* Isolated memoized typewriter so ticking characters never re-renders LandingPage! */
const HeroTypewriter: React.FC = React.memo(() => {
  const [lineIdx, setLineIdx] = useState(0);
  const [charCount, setCharCount] = useState(0);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    const full = TYPEWRITER_LINES[lineIdx];
    const delay = deleting ? 26 : charCount === full.length ? 2000 : 52;
    const t = window.setTimeout(() => {
      if (!deleting && charCount < full.length) {
        setCharCount((c) => c + 1);
      } else if (!deleting && charCount === full.length) {
        setDeleting(true);
      } else if (deleting && charCount > 0) {
        setCharCount((c) => c - 1);
      } else {
        setDeleting(false);
        setLineIdx((i) => (i + 1) % TYPEWRITER_LINES.length);
      }
    }, delay);
    return () => window.clearTimeout(t);
  }, [charCount, deleting, lineIdx]);

  return (
    <div className="mt-6 min-h-[4rem] sm:min-h-[3rem] flex items-center justify-center px-2">
      <p className="text-base sm:text-xl text-[var(--ink-muted)] font-medium inline-flex items-center gap-0.5">
        <span>{TYPEWRITER_LINES[lineIdx].slice(0, charCount)}</span>
        <span
          aria-hidden="true"
          className="inline-block w-[2px] h-5 sm:h-6 bg-[var(--accent)] animate-pulse"
        />
      </p>
    </div>
  );
});
HeroTypewriter.displayName = 'HeroTypewriter';

function useInView(ref: React.RefObject<Element | null>, rootMargin = '120px'): boolean {
  const [visible, setVisible] = useState(
    () => typeof IntersectionObserver === 'undefined',
  );
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0]) setVisible(entries[0].isIntersecting);
      },
      { rootMargin },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [ref, rootMargin]);
  return visible;
}

/* ============================================================================
   Live Animated Demo 1: Drag-and-Drop References Auto-Renumbering
   ============================================================================ */
const ReferenceSwapDemo: React.FC = React.memo(() => {
  const rootRef = useRef<HTMLDivElement>(null);
  const inView = useInView(rootRef);
  const [swapped, setSwapped] = useState(false);

  useEffect(() => {
    if (!inView) return;
    const id = window.setInterval(() => setSwapped((s) => !s), 2800);
    return () => window.clearInterval(id);
  }, [inView]);

  const firstRefNum = swapped ? 2 : 1;
  const secondRefNum = swapped ? 1 : 2;

  const list = swapped
    ? [
        { id: 'b', text: 'Vaswani et al., Attention Is All You Need (2017)' },
        { id: 'a', text: 'مهدی احمدی، «روان‌شناسی تمرکز عمیق»، ۱۴۰۳' },
      ]
    : [
        { id: 'a', text: 'مهدی احمدی، «روان‌شناسی تمرکز عمیق»، ۱۴۰۳' },
        { id: 'b', text: 'Vaswani et al., Attention Is All You Need (2017)' },
      ];

  return (
    <div ref={rootRef} className="rounded-3xl border border-[var(--border)] bg-[var(--bg-elevated)] p-5 sm:p-6 shadow-[0_18px_45px_-28px_rgba(30,26,20,0.3)]">
      <div className="flex items-center justify-between mb-4">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--ink)]">
          <ArrowUpDown className="w-3.5 h-3.5 text-[var(--accent)]" />
          جابه‌جایی خودکار رفرنس‌ها
        </span>
        <button
          type="button"
          onClick={() => setSwapped((s) => !s)}
          className="text-[10px] font-bold text-[var(--accent)] bg-[var(--accent-soft)] rounded-full px-2.5 py-1 cursor-pointer hover:opacity-80"
        >
          تست جابه‌جایی
        </button>
      </div>

      {/* Animated Persian sentence showing bracket citation flipping while ordinary `۹` stays untouched! */}
      <p className="text-sm sm:text-[15px] leading-8 text-[var(--ink)] mb-5">
        در بررسی <strong>۹</strong> پژوهش اخیر، اثر سکوت بر حافظه کاری تأیید شده است{' '}
        <motion.span
          key={`r1-${firstRefNum}`}
          initial={{ scale: 1.3, backgroundColor: 'rgba(184,93,50,0.28)' }}
          animate={{ scale: 1, backgroundColor: 'rgba(184,93,50,0.12)' }}
          transition={{ duration: 0.4 }}
          className="inline-block rounded px-1.5 font-bold text-[var(--accent)] text-xs mx-0.5"
        >
          [{toPersianDigits(firstRefNum)}]
        </motion.span>{' '}
        و معماری توجه نیز همین الگو را نشان می‌دهد{' '}
        <motion.span
          key={`r2-${secondRefNum}`}
          initial={{ scale: 1.3, backgroundColor: 'rgba(184,93,50,0.28)' }}
          animate={{ scale: 1, backgroundColor: 'rgba(184,93,50,0.12)' }}
          transition={{ duration: 0.4 }}
          className="inline-block rounded px-1.5 font-bold text-[var(--accent)] text-xs mx-0.5"
        >
          [{toPersianDigits(secondRefNum)}]
        </motion.span>
        .
      </p>

      <div className="space-y-2 pt-3 border-t border-[var(--border)]">
        {list.map((item, idx) => (
          <motion.div
            key={item.id}
            layout
            transition={{ type: 'spring', stiffness: 260, damping: 24 }}
            className="flex items-baseline gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs"
          >
            <span className="font-bold text-[var(--accent)] shrink-0">
              [{toPersianDigits(idx + 1)}]
            </span>
            <span dir="auto" className="text-[var(--ink)] truncate">
              {item.text}
            </span>
          </motion.div>
        ))}
      </div>
      <div className="mt-3 text-[10px] text-[var(--ink-muted)]">
        دقت کن: عدد معمولی <strong>۹</strong> در متن دست‌نخورده می‌ماند و فقط براکت رفرنس عوض می‌شود!
      </div>
    </div>
  );
});
ReferenceSwapDemo.displayName = 'ReferenceSwapDemo';

/* ============================================================================
   Live Animated Demo 2: Smart Persian Polish Morph
   ============================================================================ */
const PolishDemo: React.FC = React.memo(() => {
  const rootRef = useRef<HTMLDivElement>(null);
  const inView = useInView(rootRef);
  const [polished, setPolished] = useState(false);

  useEffect(() => {
    if (!inView) return;
    const id = window.setInterval(() => setPolished((p) => !p), 3200);
    return () => window.clearInterval(id);
  }, [inView]);

  return (
    <div ref={rootRef} className="rounded-3xl border border-[var(--border)] bg-[var(--bg-elevated)] p-5 sm:p-6 shadow-[0_18px_45px_-28px_rgba(30,26,20,0.3)] flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between mb-4">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--ink)]">
            <Sparkles className="w-3.5 h-3.5 text-[var(--accent)]" />
            ویراستاری هوشمند فارسی
          </span>
          <button
            type="button"
            onClick={() => setPolished((p) => !p)}
            className="text-[10px] font-bold text-[var(--ink-muted)] bg-[var(--surface-subtle)] rounded-full px-2.5 py-1 cursor-pointer hover:text-[var(--ink)]"
          >
            {polished ? 'نمایش متن خام' : 'اجرای اصلاح'}
          </button>
        </div>

        <AnimatePresence mode="wait">
          {polished ? (
            <motion.p
              key="clean"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.3 }}
              className="text-sm sm:text-[15px] leading-9 text-[var(--ink)]"
            >
              <mark className="bg-[var(--accent-soft)] text-[var(--ink)] rounded px-1">لطفاً</mark>{' '}
              دقت کنید که{' '}
              <mark className="bg-[var(--accent-soft)] text-[var(--ink)] rounded px-1">
                «برنامه‌نویسی»
              </mark>{' '}
              و{' '}
              <mark className="bg-[var(--accent-soft)] text-[var(--ink)] rounded px-1">
                کتاب‌ها
              </mark>{' '}
              در این متن{' '}
              <mark className="bg-[var(--accent-soft)] text-[var(--ink)] rounded px-1">
                واقعاً
              </mark>{' '}
              خواناتر{' '}
              <mark className="whitespace-nowrap bg-[var(--accent-soft)] text-[var(--ink)] rounded px-1">
                می‌شوند…
              </mark>
            </motion.p>
          ) : (
            <motion.p
              key="raw"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.3 }}
              className="text-sm sm:text-[15px] leading-9 text-[var(--ink-muted)]"
            >
              لطفا دقت کنید که "برنامه نویسی" و کتاب ها در این متن واقعا خواناتر{' '}
              <span className="whitespace-nowrap">می شوند ...</span>
            </motion.p>
          )}
        </AnimatePresence>
      </div>

      <div className="mt-5 flex flex-wrap gap-1.5 text-[10px]">
        {['نیم‌فاصله', 'تنوین', 'گیومه «»', 'حروف ی/ک', 'سه‌نقطه …', 'کلمه تکراری'].map((tag) => (
          <span
            key={tag}
            className="inline-flex items-center gap-1 rounded-full bg-[var(--surface-subtle)] px-2.5 py-1 text-[var(--ink-muted)] font-medium"
          >
            <Check className="w-2.5 h-2.5 text-[var(--accent)]" />
            {tag}
          </span>
        ))}
      </div>
    </div>
  );
});
PolishDemo.displayName = 'PolishDemo';

/* ============================================================================
   Minimal Auto-Cycling Persian Font Showcase (name changes + text morphs)
   ============================================================================ */
const FontShowcase: React.FC = React.memo(() => {
  const rootRef = useRef<HTMLDivElement>(null);
  const inView = useInView(rootRef, '220px');
  const [idx, setIdx] = useState(0);
  const current = PERSIAN_FONTS[idx];

  useEffect(() => {
    if (!inView) return;
    const id = window.setInterval(() => {
      setIdx((i) => (i + 1) % PERSIAN_FONTS.length);
    }, 2400);
    return () => window.clearInterval(id);
  }, [inView]);

  return (
    <div ref={rootRef} className="mt-6 rounded-3xl border border-[var(--border)] bg-[var(--bg-elevated)] px-6 py-7 sm:px-8 sm:py-8 shadow-[0_18px_45px_-28px_rgba(30,26,20,0.28)] text-center">
      <AnimatePresence mode="wait">
        <motion.div
          key={current.id}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.35 }}
          className="space-y-3"
        >
          <div className="inline-flex items-center gap-2 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] px-3.5 py-1 text-xs font-bold">
            {current.labelFa}
          </div>
          <p
            style={{ fontFamily: current.cssFamily }}
            className="text-2xl sm:text-3xl leading-[1.9] text-[var(--ink)] max-w-2xl mx-auto"
          >
            در سکوت، کلمات زیباتر نوشته می‌شوند.
          </p>
        </motion.div>
      </AnimatePresence>

      {/* Subtle dot progress indicator */}
      <div className="mt-5 flex items-center justify-center gap-1.5">
        {PERSIAN_FONTS.map((f, i) => (
          <span
            key={f.id}
            className={`h-1 rounded-full transition-all duration-300 ${
              i === idx ? 'w-5 bg-[var(--accent)]' : 'w-1.5 bg-[var(--border-strong)]'
            }`}
          />
        ))}
      </div>
    </div>
  );
});
FontShowcase.displayName = 'FontShowcase';

/* ============================================================================
   Live Animated Demo 3: Interactive Table Styles Carousel
   (LaTeX Booktabs → Normal Grid → Editorial Dark Header)
   ============================================================================ */
const TABLE_SLIDES = [
  {
    id: 'latex' as const,
    label: 'علمی (LaTeX)',
    caption: 'جدول ۱: مقایسه Booktabs',
  },
  {
    id: 'normal' as const,
    label: 'عادی',
    caption: 'جدول ۱: نمای جدولی استاندارد',
  },
  {
    id: 'editorial' as const,
    label: 'ادیتوریال',
    caption: 'جدول ۱: گزارش و ارائه',
  },
];

const TableShowcaseCard: React.FC = React.memo(() => {
  const rootRef = useRef<HTMLDivElement>(null);
  const inView = useInView(rootRef);
  const [slideIdx, setSlideIdx] = useState(0);
  const slide = TABLE_SLIDES[slideIdx];

  useEffect(() => {
    if (!inView) return;
    const id = window.setInterval(() => {
      setSlideIdx((i) => (i + 1) % TABLE_SLIDES.length);
    }, 3000);
    return () => window.clearInterval(id);
  }, [inView]);

  return (
    <motion.div
      ref={rootRef}
      whileHover={{ y: -3 }}
      className="rounded-3xl border border-[var(--border)] bg-[var(--bg-elevated)] p-5 shadow-sm flex flex-col justify-between"
    >
      <div>
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--ink)]">
            <Table2 className="w-3.5 h-3.5 text-[var(--accent)]" />
            جدول‌های تعاملی
          </div>
          <div className="inline-flex items-center gap-1">
            {TABLE_SLIDES.map((s, i) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSlideIdx(i)}
                className={`rounded-full px-2 py-0.5 text-[9.5px] font-medium transition-all cursor-pointer ${
                  i === slideIdx
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-bold'
                    : 'text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)]'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>

        <div className="min-h-[116px] flex flex-col justify-center overflow-hidden">
          <AnimatePresence mode="wait">
            <motion.div
              key={slide.id}
              initial={{ opacity: 0, x: -16 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 16 }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            >
              <div className="text-[10.5px] text-center text-[var(--ink-muted)] mb-1.5">
                <strong className="text-[var(--ink)]">{slide.caption}</strong>
              </div>
              {slide.id === 'latex' && (
                <table className="w-full text-[11px] border-t-2 border-b-2 border-[var(--ink)]">
                  <thead>
                    <tr className="border-b border-[var(--ink)]">
                      <th className="py-1.5 px-1 text-right">روش</th>
                      <th className="py-1.5 px-1 text-right">دقت</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="py-1.5 px-1">معمولی</td>
                      <td className="py-1.5 px-1">۸۲٪</td>
                    </tr>
                    <tr>
                      <td className="py-1.5 px-1">هیس‌کلاب</td>
                      <td className="py-1.5 px-1 font-bold text-[var(--accent)]">۹۸٪</td>
                    </tr>
                  </tbody>
                </table>
              )}
              {slide.id === 'normal' && (
                <table className="w-full text-[11px] border-collapse border border-[var(--border-strong)]">
                  <thead className="bg-[var(--surface-subtle)]">
                    <tr>
                      <th className="py-1.5 px-2 text-right border border-[var(--border-strong)]">ویژگی</th>
                      <th className="py-1.5 px-2 text-center border border-[var(--border-strong)]">وضعیت</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="py-1.5 px-2 border border-[var(--border-strong)]">جمع و میانگین</td>
                      <td className="py-1.5 px-2 text-center font-bold text-[#2f6653] border border-[var(--border-strong)]">✓</td>
                    </tr>
                    <tr>
                      <td className="py-1.5 px-2 border border-[var(--border-strong)]">درج تصویر</td>
                      <td className="py-1.5 px-2 text-center font-bold text-[#2f6653] border border-[var(--border-strong)]">✓</td>
                    </tr>
                  </tbody>
                </table>
              )}
              {slide.id === 'editorial' && (
                <table className="w-full text-[11px] border-collapse rounded-lg overflow-hidden">
                  <thead className="bg-[var(--ink)] text-[var(--bg)]">
                    <tr>
                      <th className="py-1.5 px-2 text-right">بخش</th>
                      <th className="py-1.5 px-2 text-left">تعداد</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="border-b border-[var(--border)] bg-[var(--bg)]">
                      <td className="py-1.5 px-2">مقدمه</td>
                      <td className="py-1.5 px-2 text-left">۴۲۰</td>
                    </tr>
                    <tr className="bg-[var(--surface-subtle)] font-bold">
                      <td className="py-1.5 px-2">جمع کل</td>
                      <td className="py-1.5 px-2 text-left text-[var(--accent)]">۱٬۲۵۰</td>
                    </tr>
                  </tbody>
                </table>
              )}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>

      <div className="mt-3 flex flex-col gap-2">
        <div className="flex items-center justify-center gap-1.5">
          {TABLE_SLIDES.map((s, i) => (
            <span
              key={s.id}
              className={`h-1 rounded-full transition-all duration-300 ${
                i === slideIdx ? 'w-5 bg-[var(--accent)]' : 'w-1.5 bg-[var(--border-strong)]'
              }`}
            />
          ))}
        </div>
        <p className="text-[10.5px] leading-5 text-[var(--ink-muted)]">
          ۵ سبک جدول با جمع و میانگین خودکار، نشان‌های ✓ و ✗ — به‌همراه درج <strong>تصویر با توضیح</strong> در دل نوشته.
        </p>
      </div>
    </motion.div>
  );
});
TableShowcaseCard.displayName = 'TableShowcaseCard';

/* ============================================================================
   Live Interactive Demo 4: Smart Local Persian Spellchecker (v0.7.0)
   ============================================================================ */
const SpellcheckDemo: React.FC = React.memo(() => {
  const [informalOn, setInformalOn] = useState(true);
  const [fixed, setFixed] = useState(false);

  const chip = (
    wrong: string,
    right: string,
    cls: string,
    label: string,
    active = true,
  ) => {
    if (fixed && active) {
      return (
        <span className="hiss-spell-fixed inline-block rounded-md px-1 font-semibold transition-colors">
          {right}
        </span>
      );
    }
    if (!active) return <span>{wrong}</span>;
    return (
      <span
        title={`${label}: ${right}`}
        className={`inline-block rounded px-0.5 cursor-help ${cls}`}
      >
        {wrong}
      </span>
    );
  };

  return (
    <div className="mt-6 rounded-3xl border border-[var(--border)] bg-[var(--bg-elevated)] p-5 sm:p-6 shadow-[0_18px_45px_-28px_rgba(30,26,20,0.3)]">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="inline-flex items-center gap-2">
          <SpellCheck2 className="w-4 h-4 text-[var(--accent)]" />
          <span className="text-xs sm:text-sm font-bold text-[var(--ink)]">
            غلط‌یاب هوشمند محلی
          </span>
          <span className="rounded-full bg-[var(--accent-soft)] text-[var(--accent)] px-2 py-0.5 text-[10px] font-bold">
            کاملاً آفلاین
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 rounded-full bg-[var(--surface-subtle)] px-3 py-1 text-[10.5px] font-medium text-[var(--ink)] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={informalOn}
              onChange={(e) => {
                setInformalOn(e.target.checked);
                setFixed(false);
              }}
              className="w-3.5 h-3.5 accent-[var(--accent)] cursor-pointer"
            />
            <span>تشخیص محاوره</span>
          </label>
          <button
            type="button"
            onClick={() => setFixed((f) => !f)}
            className="inline-flex items-center gap-1 rounded-full bg-[var(--ink)] text-[var(--bg)] px-3 py-1 text-[10.5px] font-bold hover:opacity-90 transition-opacity cursor-pointer"
          >
            {fixed ? <RotateCcw className="w-3 h-3" /> : <Check className="w-3 h-3" />}
            <span>{fixed ? 'بازنشانی نمونه' : 'اصلاح همه'}</span>
          </button>
        </div>
      </div>

      <p className="rounded-2xl border border-[var(--border)] bg-[var(--bg)] px-4 py-4 text-sm sm:text-base leading-[2.2] text-[var(--ink)] text-center">
        دیروز کتاب را روی میز{' '}
        {chip('گزاشتم', 'گذاشتم', 'hiss-spell-demo-error', 'غلط املایی')}. الان{' '}
        {chip('میخام', 'می‌خواهم', 'hiss-spell-demo-informal', 'محاوره‌ای', informalOn)}{' '}
        {chip('حزور', 'حضور', 'hiss-spell-demo-error', 'خطای هم‌آوا')} پیدا کنم تا{' '}
        {chip('اين', 'این', 'hiss-spell-demo-arabic', 'نویسه عربی')}{' '}
        {chip('کتاب ها', 'کتاب‌ها', 'hiss-spell-demo-halfspace', 'نیم‌فاصله')} را بخوانم.
      </p>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-[var(--ink-muted)]">
        <div className="flex flex-wrap items-center gap-2">
          <span className="hiss-spell-badge-error rounded-full px-2 py-0.5 font-bold">املایی و هم‌آوا</span>
          <span className="hiss-spell-badge-halfspace rounded-full px-2 py-0.5 font-bold">نیم‌فاصله</span>
          <span className="hiss-spell-badge-arabic rounded-full px-2 py-0.5 font-bold">نویسه عربی</span>
          <span className="hiss-spell-badge-informal rounded-full px-2 py-0.5 font-bold">محاوره (اختیاری)</span>
        </div>
        <span className="leading-5">
          فعال در <strong>متن، مقاله و پروپوزال</strong> روی هر ۹ فونت · مبتنی بر{' '}
          <a href="https://github.com/mallahyari/ghalatyab" target="_blank" rel="noopener noreferrer" className="underline">
            Ghalatyab
          </a>{' '}
          و{' '}
          <a href="https://github.com/roshan-research/hazm" target="_blank" rel="noopener noreferrer" className="underline">
            Hazm
          </a>
        </span>
      </div>
    </div>
  );
});
SpellcheckDemo.displayName = 'SpellcheckDemo';

/* ============================================================================
   Live Interactive Demo 5: Focus Mode & Typewriter Mini Card
   ============================================================================ */
const FOCUS_LINES = [
  'وقتی روی یک فکر کار می‌کنی، بقیه صفحه آرام محو می‌شود.',
  'فقط همین جمله فعال روشن می‌ماند تا تمرکزت نشکند.',
  'خط نوشتن هم همیشه در میانه صفحه ثابت می‌ماند.',
];

const FocusModeDemo: React.FC = React.memo(() => {
  const rootRef = useRef<HTMLDivElement>(null);
  const inView = useInView(rootRef);
  const [focusActive, setFocusActive] = useState(true);
  const [activeIdx, setActiveIdx] = useState(1);

  useEffect(() => {
    if (!focusActive || !inView) return;
    const id = window.setInterval(() => {
      setActiveIdx((i) => (i + 1) % FOCUS_LINES.length);
    }, 2800);
    return () => window.clearInterval(id);
  }, [focusActive, inView]);

  return (
    <motion.div
      ref={rootRef}
      whileHover={{ y: -3 }}
      className="rounded-3xl border border-[var(--border)] bg-[var(--bg-elevated)] p-5 shadow-sm flex flex-col justify-between gap-4"
    >
      <div>
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--ink)]">
            <Focus className="w-3.5 h-3.5 text-[var(--accent)]" />
            حالت سکون و ماشین‌تحریر
          </div>
          <button
            type="button"
            onClick={() => setFocusActive((v) => !v)}
            className={`text-[10px] font-bold rounded-full px-2.5 py-0.5 cursor-pointer transition-colors ${
              focusActive
                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'bg-[var(--surface-subtle)] text-[var(--ink-muted)] hover:text-[var(--ink)]'
            }`}
          >
            {focusActive ? 'روشن' : 'خاموش'}
          </button>
        </div>

        <div className="space-y-1.5 text-xs leading-6">
          {FOCUS_LINES.map((line, i) => {
            const isActive = focusActive && i === activeIdx;
            const isDim = focusActive && i !== activeIdx;
            return (
              <button
                key={i}
                type="button"
                onClick={() => {
                  setFocusActive(true);
                  setActiveIdx(i);
                }}
                className={`w-full text-right rounded-xl px-2.5 py-1.5 transition-all duration-300 cursor-pointer ${
                  isActive
                    ? 'bg-[var(--accent-soft)] text-[var(--ink)] font-semibold opacity-100'
                    : isDim
                    ? 'text-[var(--ink)] opacity-25 hover:opacity-60'
                    : 'text-[var(--ink)] opacity-85 hover:bg-[var(--surface-subtle)]'
                }`}
              >
                {line}
              </button>
            );
          })}
        </div>
      </div>

      {/* Live Status Notification Strip */}
      <div
        role="status"
        className={`flex items-center gap-2 rounded-2xl border px-3 py-2 text-[10.5px] leading-5 transition-colors ${
          focusActive
            ? 'border-[var(--accent)]/30 bg-[var(--accent-soft)] text-[var(--ink)]'
            : 'border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--ink-muted)]'
        }`}
      >
        <span
          aria-hidden="true"
          className={`w-2 h-2 rounded-full shrink-0 ${
            focusActive ? 'bg-[var(--accent)] animate-pulse' : 'bg-[var(--ink-faint)]'
          }`}
        />
        <span>
          {focusActive ? (
            <>
              <strong>حالت سکون فعال است</strong> — فقط جمله شماره {toPersianDigits(activeIdx + 1)} روشن می‌ماند.
            </>
          ) : (
            'حالت سکون خاموش است — همه جمله‌ها یکسان نمایش داده می‌شوند.'
          )}
        </span>
      </div>
    </motion.div>
  );
});
FocusModeDemo.displayName = 'FocusModeDemo';

/* ============================================================================
   Main Animated Landing Page
   ============================================================================ */
export const LandingPage: React.FC<LandingPageProps> = ({ existingName, onEnter }) => {
  const [degree, setDegree] = useState(() => loadProfile()?.degree);
  const [nameInput, setNameInput] = useState(existingName || '');
  const [nameModalOpen, setNameModalOpen] = useState(false);
  useDialogFocus(nameModalOpen,()=>setNameModalOpen(false))

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = nameInput.trim();
    if (!trimmed) return;
    onEnter(trimmed, degree);
  };

  const handleHeaderStart = () => {
    if (existingName && existingName.trim()) {
      onEnter(existingName.trim(), degree);
    } else {
      setNameModalOpen(true);
    }
  };

  return (
    <div className="paper-grain min-h-screen flex flex-col bg-[var(--bg)] text-[var(--ink)]">
      {/* Minimal Header */}
      <header className="sticky top-0 z-30 h-16 px-5 sm:px-8 max-w-6xl w-full mx-auto flex items-center justify-between bg-[var(--bg)]/94 border-b border-transparent">
        <BrandLogo size="md" animated showTag />
        <button
          type="button"
          onClick={handleHeaderStart}
          className="inline-flex items-center gap-1.5 rounded-full bg-[var(--ink)] text-[var(--bg)] px-4 sm:px-5 py-2 text-xs font-bold hover:opacity-90 transition-opacity cursor-pointer"
        >
          {existingName ? 'بازگشت به نوشته‌ها' : 'شروع نوشتن'}
          <ArrowLeft className="w-3.5 h-3.5" />
        </button>
      </header>

      {/* Instant Name-Entry Modal when clicking "شروع نوشتن" */}
      <AnimatePresence>
        {nameModalOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setNameModalOpen(false)}
              className="fixed inset-0 z-50 bg-black/30 backdrop-blur-[2px]"
            />
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 pointer-events-none">
              <motion.form
                onSubmit={handleSubmit}
                initial={{ opacity: 0, scale: 0.94, y: 12 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96 }}
                role="dialog" aria-modal="true" aria-label="شروع نوشتن" tabIndex={-1} className="pointer-events-auto w-full max-w-sm max-h-[90dvh] overflow-y-auto rounded-3xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-6 shadow-2xl text-center"
              >
                <div className="flex justify-center mb-3">
                  <BrandLogo size="sm" animated />
                </div>
                <h2 className="text-base font-bold text-[var(--ink)]">
                  به هیس! خوش آمدی
                </h2>
                <p className="text-xs text-[var(--ink-muted)] mt-1 mb-4">
                  نام و نوشته‌ها فقط در این مرورگر می‌مانند. برای انتقال یا نگهداری، پشتیبان بگیر.
                </p>
                <input
                  type="text"
                  autoFocus
                  required
                  maxLength={32}
                  dir="rtl"
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  placeholder="اسمت چیه؟ (مثلاً: سارا)"
                  className="w-full rounded-2xl border border-[var(--border-strong)] bg-[var(--bg)] px-4 py-3 text-sm text-center text-[var(--ink)] placeholder:text-[var(--ink-faint)] outline-none focus:ring-2 focus:ring-[var(--accent)]/40"
                />
                <StudentPicker value={degree} onChange={setDegree} />
                <div className="mt-4 flex gap-2">
                  <button
                    type="button"
                    onClick={() => setNameModalOpen(false)}
                    className="rounded-2xl px-4 py-2.5 text-xs text-[var(--ink-muted)] hover:bg-[var(--surface-hover)] cursor-pointer"
                  >
                    انصراف
                  </button>
                  <button
                    type="submit"
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-2xl bg-[var(--ink)] text-[var(--bg)] py-2.5 text-xs font-bold hover:opacity-90 cursor-pointer"
                  >
                    ورود به پنل نوشتن
                    <ArrowLeft className="w-3.5 h-3.5" />
                  </button>
                </div>
              </motion.form>
            </div>
          </>
        )}
      </AnimatePresence>

      {/* HERO SECTION — Live Typewriter + Zero-Friction Local Entry */}
      <section className="relative pt-12 pb-16 sm:pt-20 sm:pb-24 px-5 sm:px-8">
        <div className="max-w-4xl mx-auto text-center">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="inline-flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 rounded-2xl sm:rounded-full border border-[var(--border)] bg-[var(--bg-elevated)] px-4 py-1.5 text-[11px] leading-5 font-medium text-[var(--ink-muted)] mb-7 shadow-sm max-w-[92vw]"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] animate-pulse shrink-0" />
            <span>اختصاصی برای <strong className="text-[var(--ink)]">زبان فارسی</strong></span>
            <span className="hidden sm:inline opacity-40">·</span>
            <span className="hidden sm:inline">مناسب نوشتن متن و مقاله</span>
            <span className="opacity-40">·</span>
            <span>رایگان و بدون ثبت‌نام</span>
          </motion.div>

          <motion.h1
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.08 }}
            className="font-display text-5xl sm:text-6xl lg:text-[72px] leading-[1.15] text-[var(--ink)]"
          >
            در سکوت <span className="text-[var(--accent)]">بنویس</span>
          </motion.h1>

          <p className="mt-4 max-w-xl mx-auto text-sm sm:text-base leading-8 text-[var(--ink)]/85 font-medium">
            ساخته‌شده فقط برای <strong>زبان شیرین فارسی</strong> — هم برای متن‌ها و یادداشت‌های آزاد،
            هم برای مقاله‌ها و پایان‌نامه‌های علمی.
          </p>

          {/* LIVE TYPEWRITER SENTENCE (isolated component — zero full-page re-renders!) */}
          <HeroTypewriter />

          {/* 1-Field Local Name Entry (local-first — zero password/phone!) */}
          <motion.form
            id="start"
            onSubmit={handleSubmit}
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.16 }}
            className="mt-9 max-w-md mx-auto flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 p-2 rounded-3xl sm:rounded-full border border-[var(--border-strong)] bg-[var(--bg-elevated)] shadow-[0_20px_50px_-28px_rgba(30,26,20,0.38)]"
          >
            <input
              type="text"
              dir="rtl"
              required
              maxLength={32}
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              placeholder="اسمت چیه؟ (مثلاً: سارا)"
              className="flex-1 bg-transparent px-4 py-2.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-faint)] outline-none text-center sm:text-right"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-2 rounded-full bg-[var(--ink)] text-[var(--bg)] px-6 py-3 text-sm font-bold hover:opacity-90 transition-opacity cursor-pointer shrink-0"
            >
              {existingName ? 'ادامه نوشتن' : 'شروع نوشتن'}
              <ArrowLeft className="w-4 h-4" />
            </button>
          </motion.form>
          <StudentPicker value={degree} onChange={setDegree} />

          <p className="mt-3 text-[11px] text-[var(--ink-muted)]">
            نام نمایشی و نوشته‌ها در همین مرورگر ذخیره می‌شوند. برای نگهداری و انتقال، پشتیبان بگیر.
          </p>
        </div>
      </section>

      {/* LIVE ANIMATED SHOWCASES */}
      <section className="py-12 sm:py-16 px-5 sm:px-8 max-w-6xl w-full mx-auto">
        <div className="mb-8 sm:mb-10 flex justify-center sm:justify-start">
          <a
            href="/help/"
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-4 py-2 text-xs sm:text-sm font-medium text-[var(--ink)] hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors shadow-sm"
          >
            آشنایی با امکانات هیس!
            <ArrowLeft className="w-3.5 h-3.5" />
          </a>
        </div>
        {/* Two Clear Modes: نوشتن متن vs نوشتن مقاله */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
          <div className="rounded-3xl border border-[var(--border)] bg-[var(--bg-elevated)] p-5">
            <div className="text-xs font-bold text-[var(--ink)] mb-1">حالت «نوشتن متن»</div>
            <p className="text-xs leading-6 text-[var(--ink-muted)]">
              برای یادداشت روزانه، مقاله وبلاگی، کپشن، نامه و متن‌های آزاد فارسی — سبک، بدون شلوغی، همراه با <strong>غلط‌یاب زنده آفلاین</strong>، حالت سکون، ماشین‌تحریر، اصلاح فارسی و خروجی PDF/Word.
            </p>
          </div>
          <div className="rounded-3xl border border-[var(--accent)]/30 bg-[var(--accent-soft)] p-5">
            <div className="text-xs font-bold text-[var(--ink)] mb-1">حالت «نوشتن مقاله»</div>
            <p className="text-xs leading-6 text-[var(--ink)]/80">
              برای پژوهش، گزارش دانشگاهی و پایان‌نامه فارسی — به‌علاوه مدیریت <strong>منابع و ارجاع [۱] با <span dir="ltr">Drag &amp; Drop</span></strong>، <strong>غلط‌یاب زنده</strong>، <strong>پاورقی دوزبانه</strong>، <strong>تصویر با توضیح</strong> و <strong>جدول علمی LaTeX</strong>.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <ReferenceSwapDemo />
          <PolishDemo />
        </div>

        {/* Live Interactive Smart Local Spellcheck Showcase */}
        <SpellcheckDemo />

        {/* Live Interactive Famous Persian Fonts Showcase */}
        <FontShowcase />

        {/* Second Row: Focus + Table Booktabs + Footnote Preview */}
        <div className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-5">
          {/* Focus Mode Mini Card */}
          <FocusModeDemo />

          {/* Academic & Standard Tables Carousel Card */}
          <TableShowcaseCard />

          {/* Footnote & Export Card */}
          <motion.div
            whileHover={{ y: -3 }}
            className="rounded-3xl border border-[var(--border)] bg-[var(--bg-elevated)] p-5 shadow-sm flex flex-col justify-between"
          >
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--ink)] mb-3">
                <BookMarked className="w-3.5 h-3.5 text-[var(--accent)]" />
                پاورقی دوزبانه + Word و PDF
              </div>
              <p className="text-xs leading-7 text-[var(--ink)]">
                داخل متن فارسی، بالانویس دقیقاً با عدد فارسی می‌افتد
                <sup className="text-[var(--accent)] font-bold mx-0.5">۱</sup>.
              </p>
              <div
                dir="ltr"
                className="mt-3 pt-2.5 border-t border-[var(--border)] text-[11px] text-[var(--ink-muted)] text-left"
              >
                <strong className="text-[var(--ink)]">1.</strong> Aligned left in English digits.
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5 text-[10px] font-medium text-[var(--ink-muted)]">
              <span className="rounded-full bg-[var(--surface-subtle)] px-2.5 py-0.5">Word (.docx)</span>
              <span className="rounded-full bg-[var(--surface-subtle)] px-2.5 py-0.5">PDF A4</span>
              <span className="rounded-full bg-[var(--surface-subtle)] px-2.5 py-0.5">۹ گزینه فونت فارسی</span>
            </div>
          </motion.div>
        </div>
      </section>

      {/* TRUST & PRIVACY STRIP */}
      <section className="py-12 px-5 sm:px-8 max-w-5xl w-full mx-auto">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-center sm:text-right">
          {[
            {
              icon: HardDrive,
              title: 'ذخیره خودکار محلی',
              desc: 'پس از مکث در تایپ، نوشته روی همین مرورگر ذخیره می‌شود. از نوشته‌های مهمت نسخه پشتیبان بگیر.',
            },
            {
              icon: ShieldCheck,
              title: 'بدون لاگین و بدون آپلود',
              desc: 'تمام متن‌ها و تصاویر فقط روی سیستم خودت می‌مانند. هر وقت بخواهی می‌توانی بکاپ بگیری یا همه را پاک کنی.',
            },
            {
              icon: FileText,
              title: 'مخصوص متن‌های جدی فارسی',
              desc: 'بی‌نازنین، وزیرمتن، نسخ و امیری — هم برای یادداشت روزانه و هم برای مقاله و پایان‌نامه.',
            },
          ].map((item) => (
            <div
              key={item.title}
              className="rounded-2xl border border-[var(--border)] bg-[var(--bg-elevated)]/70 p-5"
            >
              <item.icon className="w-5 h-5 text-[var(--accent)] mx-auto sm:mx-0 mb-2.5" />
              <h3 className="text-sm font-bold text-[var(--ink)]">{item.title}</h3>
              <p className="text-xs leading-6 text-[var(--ink-muted)] mt-1.5">{item.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Footer */}
      <footer className="mt-auto border-t border-[var(--border)] py-8 px-5 sm:px-8 text-center text-xs text-[var(--ink-muted)]">
        <div className="flex flex-col sm:flex-row items-center justify-center gap-2 sm:gap-4">
          <BrandLogo size="sm" animated={false} />
          <span className="hidden sm:inline opacity-40">·</span>
          <span>ساخته‌شده با عشق برای همه کسانی که دوست دارن بنویسند.</span>
          <span className="hidden sm:inline opacity-40">·</span>
          <a
            href="https://alimoeinian.top"
            target="_blank"
            rel="noopener noreferrer"
            dir="ltr"
            className="font-medium text-[var(--ink)] hover:text-[var(--accent)] underline underline-offset-4 transition-colors"
          >
            alimoeinian.top
          </a>
        </div>
        <nav className="flex justify-center gap-4 flex-wrap mt-5 underline"><a href="/help/">راهنما</a><a href="/proposal/">راهنمای پروپوزال</a><a href="/privacy/">حریم خصوصی</a><a href="/terms/">شرایط استفاده</a><a href="/contact/">تماس</a><a href="/about/">درباره ما</a><a href="/faq/">پرسش‌های متداول</a></nav>
      </footer>
    </div>
  );
};
