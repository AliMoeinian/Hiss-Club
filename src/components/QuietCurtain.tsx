import React, { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';

export type CurtainMode = 'boot' | 'enter' | 'exit';

export interface CurtainRequest {
  id: number;
  mode: CurtainMode;
  name?: string;
  onMidpoint?: () => void;
}

interface QuietCurtainProps {
  request: CurtainRequest | null;
  onDone: (id: number) => void;
}

// Classic letterpress folio curve — deliberate start, silky cushioned settle
const FOLIO_EASE: [number, number, number, number] = [0.76, 0, 0.24, 1];
const INK_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

/**
 * Pure GPU-composited (`transform` + `opacity` ONLY) Folio & Ink transition overlay.
 * Lives OUTSIDE the scrolling document so fixed paper-grain & sticky headers never re-rasterize.
 */
export const QuietCurtain: React.FC<QuietCurtainProps> = ({ request, onDone }) => {
  const reduced = useReducedMotion();
  const [phase, setPhase] = useState<'closing' | 'hold' | 'opening'>(() =>
    request?.mode === 'boot' ? 'hold' : 'closing',
  );

  useEffect(() => {
    if (!request) return;
    if (reduced) {
      request.onMidpoint?.();
      onDone(request.id);
      return;
    }

    const timers: number[] = [];
    if (request.mode === 'boot') {
      // Initial visit starts closed, reveals emblem cleanly, then parts the folio covers
      setPhase('hold');
      timers.push(window.setTimeout(() => setPhase('opening'), 680));
      timers.push(window.setTimeout(() => onDone(request.id), 1320));
    } else {
      // Enter / Exit: folio covers shut -> switch route silently -> open to reveal new scene
      setPhase('closing');
      timers.push(
        window.setTimeout(() => {
          setPhase('hold');
          request.onMidpoint?.();
        }, 380),
      );
      timers.push(window.setTimeout(() => setPhase('opening'), 880));
      timers.push(window.setTimeout(() => onDone(request.id), 1460));
    }

    return () => {
      timers.forEach((t) => window.clearTimeout(t));
    };
  }, [request?.id, reduced]);

  if (!request || reduced) return null;

  const isBoot = request.mode === 'boot';
  const isEnter = request.mode === 'enter';
  const isOpen = phase === 'opening';
  const isClosed = phase === 'hold';
  const showCenter = phase === 'hold';

  // Classic matte ink-espresso cloth cover for boot/enter, calm warm charcoal-sage tint for exit
  const leafBg = request.mode === 'exit' ? '#1E211D' : '#1A1613';
  const accentColor = request.mode === 'exit' ? '#C99155' : '#C96D3E';

  const eyebrow = isBoot
    ? 'در سکوت بنویس'
    : isEnter
      ? 'در سکوت بنویس'
      : 'نوشته‌هایت امن ذخیره شدند';

  const headline = isBoot
    ? 'هیس'
    : isEnter
      ? `خوش آمدی، ${request.name?.trim() || 'دوست خوب'}`
      : 'تا نوشتن بعدی…';

  return (
    <div
      aria-hidden="true"
      className={`no-print fixed inset-0 z-[200] overflow-hidden ${
        isBoot || isOpen ? 'pointer-events-none' : 'pointer-events-auto'
      }`}
    >
      {/* Left Folio Leaf */}
      <motion.div
        key={`l-${request.id}`}
        initial={{ x: isBoot ? '0%' : '-102%' }}
        animate={{ x: isOpen ? '-102%' : '0%' }}
        transition={{ duration: isOpen ? 0.56 : 0.36, ease: FOLIO_EASE }}
        style={{ backgroundColor: leafBg }}
        className="absolute inset-y-0 left-0 w-[50.4%] will-change-transform border-r border-[#F4EFE4]/8"
      />

      {/* Right Folio Leaf */}
      <motion.div
        key={`r-${request.id}`}
        initial={{ x: isBoot ? '0%' : '102%' }}
        animate={{ x: isOpen ? '102%' : '0%' }}
        transition={{ duration: isOpen ? 0.56 : 0.36, ease: FOLIO_EASE }}
        style={{ backgroundColor: leafBg }}
        className="absolute inset-y-0 right-0 w-[50.4%] will-change-transform border-l border-[#F4EFE4]/8"
      />

      {/* Split vertical center spine seam (top & bottom of crest — zero line crossing the text!) */}
      <motion.div
        key={`seam-t-${request.id}`}
        initial={{ scaleY: isBoot ? 0.2 : 0, opacity: isBoot ? 0.7 : 0 }}
        animate={{
          scaleY: isOpen ? 0 : isClosed ? 1 : 0.65,
          opacity: isOpen ? 0 : 0.48,
        }}
        transition={{ duration: isOpen ? 0.25 : 0.38, ease: INK_EASE }}
        style={{ backgroundColor: accentColor, height: 'calc(50% - 120px)' }}
        className="absolute top-0 left-1/2 -translate-x-1/2 w-[1px] origin-top will-change-transform"
      />
      <motion.div
        key={`seam-b-${request.id}`}
        initial={{ scaleY: isBoot ? 0.2 : 0, opacity: isBoot ? 0.7 : 0 }}
        animate={{
          scaleY: isOpen ? 0 : isClosed ? 1 : 0.65,
          opacity: isOpen ? 0 : 0.48,
        }}
        transition={{ duration: isOpen ? 0.25 : 0.38, ease: INK_EASE }}
        style={{ backgroundColor: accentColor, height: 'calc(50% - 120px)' }}
        className="absolute bottom-0 left-1/2 -translate-x-1/2 w-[1px] origin-bottom will-change-transform"
      />

      {/* Center Letterpress Crest & Greeting (transparent so the parted folio doors show cleanly!) */}
      <motion.div
        key={`crest-${request.id}`}
        initial={{ opacity: isBoot ? 1 : 0, y: isBoot ? 0 : 10 }}
        animate={{
          opacity: showCenter ? 1 : 0,
          y: isOpen ? -12 : showCenter ? 0 : 10,
        }}
        transition={{ duration: isOpen ? 0.22 : 0.28, ease: INK_EASE }}
        className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center will-change-transform"
      >
        {/* Minimalist Decorative Frame Corners */}
        <div className="relative flex flex-col items-center py-8 px-10 sm:px-14">
          <span
            style={{ borderColor: `${accentColor}55` }}
            className="absolute top-0 right-0 w-4 h-4 border-t border-r"
          />
          <span
            style={{ borderColor: `${accentColor}55` }}
            className="absolute bottom-0 left-0 w-4 h-4 border-b border-l"
          />

          {/* Signature Hush-to-Nib SVG Mark */}
          <svg
            viewBox="0 0 88 30"
            fill="none"
            className="w-20 h-7 mb-5"
          >
            {/* Three ambient sound waves settling quietly toward the nib */}
            <motion.line
              x1="78"
              y1="5"
              x2="78"
              y2="25"
              stroke="#F4EFE4"
              strokeOpacity="0.32"
              strokeWidth="2.6"
              strokeLinecap="round"
              initial={{ scaleY: 1 }}
              animate={{ scaleY: request.mode === 'exit' ? [1, 0.25] : [0.4, 1, 0.45] }}
              style={{ transformOrigin: '78px 15px' }}
              transition={{ duration: 0.55, ease: INK_EASE }}
            />
            <motion.line
              x1="69"
              y1="8"
              x2="69"
              y2="22"
              stroke="#F4EFE4"
              strokeOpacity="0.54"
              strokeWidth="2.6"
              strokeLinecap="round"
              initial={{ scaleY: 0.9 }}
              animate={{ scaleY: request.mode === 'exit' ? [0.9, 0.25] : [0.85, 0.45, 0.85] }}
              style={{ transformOrigin: '69px 15px' }}
              transition={{ duration: 0.55, delay: 0.06, ease: INK_EASE }}
            />
            <motion.line
              x1="60"
              y1="11"
              x2="60"
              y2="19"
              stroke="#F4EFE4"
              strokeOpacity="0.82"
              strokeWidth="2.6"
              strokeLinecap="round"
              initial={{ scaleY: 0.8 }}
              animate={{ scaleY: request.mode === 'exit' ? [0.8, 0.25] : [0.5, 1, 0.6] }}
              style={{ transformOrigin: '60px 15px' }}
              transition={{ duration: 0.55, delay: 0.12, ease: INK_EASE }}
            />

            {/* Hush Line */}
            <line
              x1="52"
              y1="15"
              x2="31"
              y2="15"
              stroke="#F4EFE4"
              strokeWidth="2.2"
              strokeLinecap="round"
            />

            {/* Fountain-pen nib pointing left (RTL!) */}
            <path
              d="M32 15 L22.5 6.8 C19.5 9.2 15.2 12.2 9.5 15 C15.2 17.8 19.5 20.8 22.5 23.2 Z"
              fill="#F4EFE4"
            />
            <line x1="9.5" y1="15" x2="21.5" y2="15" stroke={leafBg} strokeWidth="1.7" strokeLinecap="round" />
            <circle cx="22.3" cy="15" r="2" fill={leafBg} />

            {/* Warm terracotta ink dot */}
            <motion.circle
              cx="5.5"
              cy="15"
              r="2.8"
              fill={accentColor}
              initial={{ scale: 0.6, opacity: 0.4 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ duration: 0.4, ease: INK_EASE }}
            />
          </svg>

          {/* Wordmark / Greeting */}
          <div dir="rtl" className="flex items-baseline justify-center gap-0.5 leading-none">
            <span
              className={
                isBoot
                  ? 'font-display text-5xl sm:text-6xl text-[#F4EFE4] tracking-tight'
                  : 'text-2xl sm:text-3xl font-bold text-[#F4EFE4]'
              }
            >
              {headline}
            </span>
            {isBoot && (
              <span
                style={{ color: accentColor }}
                className="font-display text-5xl sm:text-6xl leading-none"
              >
                !
              </span>
            )}
          </div>

          {/* Hairline sweeping ink underline */}
          <div className="mt-4 w-36 h-[1.5px] bg-[#F4EFE4]/15 overflow-hidden rounded-full">
            <motion.div
              key={`line-${request.id}`}
              initial={{ scaleX: 0 }}
              animate={{ scaleX: showCenter ? 1 : 0 }}
              transition={{ duration: isBoot ? 0.5 : 0.44, ease: INK_EASE }}
              style={{ backgroundColor: accentColor }}
              className="w-full h-full origin-right will-change-transform"
            />
          </div>

          {/* Calm Persian Subtitle */}
          <p
            dir="rtl"
            className="mt-3 text-xs sm:text-[13px] text-[#C9C1B4] font-medium tracking-wide"
          >
            {eyebrow}
          </p>
        </div>
      </motion.div>
    </div>
  );
};
