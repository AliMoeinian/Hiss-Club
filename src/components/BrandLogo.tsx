import React from 'react';
import { motion } from 'framer-motion';

interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg';
  animated?: boolean;
  showTag?: boolean;
  className?: string;
}

/**
 * Creative HissClub («هیس!») Logo Mark — Silence × Writing
 * Reading right-to-left (Persian direction):
 *   1. Three tiny ambient noise bars on the right gradually quiet down
 *   2. They flatten into a single serene horizontal hush line
 *   3. That exact line transforms seamlessly into a crisp fountain-pen nib
 *      leaving a warm terracotta ink dot.
 * Meaning: "Silence the noise — write calmly."
 */
export const BrandLogo: React.FC<BrandLogoProps> = ({
  size = 'md',
  animated = true,
  showTag = false,
  className = '',
}) => {
  const cfg = {
    sm: { icon: 'h-6 w-[46px]', word: 'text-[22px]', bang: 'text-[21px]', tag: 'text-[10px]' },
    md: { icon: 'h-7 w-[54px]', word: 'text-[26px]', bang: 'text-[24px]', tag: 'text-[11px]' },
    lg: { icon: 'h-11 w-[84px]', word: 'text-5xl', bang: 'text-5xl', tag: 'text-xs' },
  }[size];

  return (
    <span className={`inline-flex items-center gap-2 select-none ${className}`} dir="rtl">
      {/* Noise Waves → Flat Silence Line → Fountain Pen Nib */}
      <svg
        viewBox="0 0 60 28"
        fill="none"
        aria-hidden="true"
        className={`${cfg.icon} shrink-0 overflow-visible ${size === 'sm' ? 'hidden sm:block' : ''}`}
      >
        {/* Right side: 3 subtle sound waves fading downward into stillness */}
        <motion.line
          x1="54"
          y1="5.5"
          x2="54"
          y2="22.5"
          stroke="var(--ink)"
          strokeWidth="2.4"
          strokeLinecap="round"
          opacity="0.32"
          animate={animated ? { scaleY: [0.55, 1, 0.45, 0.55] } : undefined}
          style={{ transformOrigin: '54px 14px' }}
          transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
        />
        <motion.line
          x1="48"
          y1="8.5"
          x2="48"
          y2="19.5"
          stroke="var(--ink)"
          strokeWidth="2.4"
          strokeLinecap="round"
          opacity="0.52"
          animate={animated ? { scaleY: [0.95, 0.45, 0.85, 0.95] } : undefined}
          style={{ transformOrigin: '48px 14px' }}
          transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut', delay: 0.25 }}
        />
        <motion.line
          x1="42"
          y1="11.2"
          x2="42"
          y2="16.8"
          stroke="var(--ink)"
          strokeWidth="2.4"
          strokeLinecap="round"
          opacity="0.78"
          animate={animated ? { scaleY: [0.6, 1, 0.55, 0.6] } : undefined}
          style={{ transformOrigin: '42px 14px' }}
          transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut', delay: 0.5 }}
        />

        {/* Middle: the sound flattens into a calm horizontal line of silence */}
        <motion.line
          x1="37"
          y1="14"
          x2="21.5"
          y2="14"
          stroke="var(--ink)"
          strokeWidth="2.2"
          strokeLinecap="round"
          initial={animated ? { pathLength: 0.7 } : undefined}
          animate={animated ? { pathLength: [0.7, 1, 1, 0.7] } : undefined}
          transition={{ duration: 3.6, repeat: Infinity, ease: 'easeInOut' }}
        />

        {/* Left: sleek horizontal calligraphy / fountain-pen nib pointing left (RTL writing!) */}
        <path
          d="M22.5 14 L14.5 6.8 C12.5 8.5 9.2 11.4 4.5 14 C9.2 16.6 12.5 19.5 14.5 21.2 Z"
          fill="var(--ink)"
        />
        {/* Crisp negative-space nib slit + breather hole */}
        <line x1="4.5" y1="14" x2="14" y2="14" stroke="var(--bg)" strokeWidth="1.5" strokeLinecap="round" />
        <circle cx="14.5" cy="14" r="1.7" fill="var(--bg)" />

        {/* Warm terracotta drop of quiet ink right at the tip */}
        <motion.circle
          cx="2.6"
          cy="14"
          r="2.1"
          fill="var(--accent)"
          animate={animated ? { opacity: [1, 0.35, 1], scale: [1, 0.8, 1] } : undefined}
          style={{ transformOrigin: '2.6px 14px' }}
          transition={{ duration: 1.9, repeat: Infinity, ease: 'easeInOut' }}
        />
      </svg>

      {/* Sharp Persian Display Wordmark */}
      <span className="inline-flex items-baseline leading-none">
        <span className={`font-display ${cfg.word} leading-none text-[var(--ink)] tracking-tight`}>
          هیس
        </span>
        <span
          aria-hidden="true"
          className={`font-display ${cfg.bang} leading-none text-[var(--accent)] -mr-0.5`}
        >
          !
        </span>
      </span>

      {showTag && (
        <span
          className={`${cfg.tag} font-semibold text-[var(--ink-muted)] border-r border-[var(--border-strong)] pr-2 tracking-wide`}
          dir="ltr"
        >
          HissClub
        </span>
      )}
    </span>
  );
};
