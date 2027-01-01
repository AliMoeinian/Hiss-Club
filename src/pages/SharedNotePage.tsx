import React, { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Printer, ArrowRight } from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { fetchSharedNote } from '../lib/shareApi';
import { extractImageIdsFromMarkdown, getImagesMap } from '../lib/imageStore';
import { renderMarkdownToHtml } from '../lib/markdown';
import { countWords, estimateReadingMinutes, toPersianDigits } from '../lib/persianPolish';
import type { PaperTheme, SharedNote, StoredImage } from '../types';

const ALLOWED_THEMES = new Set<PaperTheme>([
  'cream',
  'sepia',
  'sage',
  'sky',
  'blush',
  'paper',
  'night',
  'slate',
]);

export const SharedNotePage: React.FC = () => {
  const { slug } = useParams();
  const [note, setNote] = useState<SharedNote | null>(null);
  const [imagesMap, setImagesMap] = useState<Record<string, StoredImage>>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    if (!slug) return;
    fetchSharedNote(slug)
      .then(async (res) => {
        if (!mounted) return;
        setNote(res);
        if (res?.theme && ALLOWED_THEMES.has(res.theme)) {
          document.documentElement.setAttribute('data-theme', res.theme);
        }
        if (res?.content) {
          const ids = extractImageIdsFromMarkdown(res.content);
          if (ids.length > 0) {
            const imgs = await getImagesMap(ids);
            if (mounted) setImagesMap(imgs);
          }
        }
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [slug]);

  const html = useMemo(() => renderMarkdownToHtml(note?.content || '', imagesMap), [note?.content, imagesMap]);
  const words = useMemo(() => countWords(note?.content || ''), [note?.content]);
  const mins = estimateReadingMinutes(words);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bg)] text-[var(--ink-muted)] text-xs">
        در حال باز کردن صفحه...
      </div>
    );
  }

  if (!note) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 px-6 bg-[var(--bg)] text-center">
        <BrandLogo size="lg" />
        <p className="text-sm text-[var(--ink-muted)]">این نوشته پیدا نشد یا حذف شده است.</p>
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 rounded-full bg-[var(--ink)] text-[var(--bg)] px-5 py-2.5 text-xs font-bold"
        >
          <ArrowRight className="w-3.5 h-3.5" />
          شروع یک نوشته جدید
        </Link>
      </div>
    );
  }

  return (
    <div className="paper-grain min-h-screen flex flex-col bg-[var(--bg)] text-[var(--ink)]">
      <header className="no-print max-w-[720px] w-full mx-auto px-5 sm:px-8 pt-6 flex items-center justify-between">
        <Link to="/">
          <BrandLogo size="sm" />
        </Link>
        <div className="flex items-center gap-3 text-xs text-[var(--ink-muted)] persian-nums">
          <span>{toPersianDigits(mins)} دقیقه خواندن</span>
          <button
            onClick={() => window.print()}
            className="p-2 rounded-xl hover:bg-[var(--surface-hover)] text-[var(--ink)] cursor-pointer"
            title="چاپ یا دانلود PDF"
          >
            <Printer className="w-4 h-4" />
          </button>
        </div>
      </header>

      <main className="print-sheet flex-1 max-w-[720px] w-full mx-auto px-5 sm:px-8 pt-12 pb-20">
        {note.title && (
          <h1 className="font-editor text-3xl sm:text-4xl font-bold leading-snug mb-8 pb-5 border-b border-[var(--border)]">
            {note.title}
          </h1>
        )}
        <article
          className="quiet-prose"
          dangerouslySetInnerHTML={{ __html: html }}
        />
      </main>

      <footer className="no-print max-w-[720px] w-full mx-auto px-5 sm:px-8 pb-10 pt-6 border-t border-[var(--border)] flex items-center justify-between text-[11px] text-[var(--ink-muted)]">
        <span>نوشته‌شده در سکوت، با هیس!</span>
        <Link to="/" className="hover:text-[var(--ink)] underline underline-offset-4">
          نوشتن خودت را شروع کن
        </Link>
      </footer>
    </div>
  );
};
