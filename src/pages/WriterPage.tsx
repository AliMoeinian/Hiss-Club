import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  PanelRight,
  Focus,
  AlignVerticalJustifyCenter,
  Sparkles,
  Eye,
  PenLine,
  Share2,
  SlidersHorizontal,
  Undo2,
  Plus,
  Clock,
  ImagePlus,
  BookMarked,
  Table2,
  Quote,
  Maximize2,
  Minimize2,
  User,
  Bold,
  Italic,
  List,
  ListOrdered,
  IndentIncrease,
  IndentDecrease,
} from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { RichBlockEditor, type RichBlockEditorHandle } from '../components/RichBlockEditor';
import { DocumentsDrawer } from '../components/DocumentsDrawer';
import { ShareExportModal } from '../components/ShareExportModal';
import { SettingsPopover } from '../components/SettingsPopover';
import { LocalAccountModal } from '../components/LocalAccountModal';
import {
  FootnoteInsertModal,
  ImageInsertModal,
  ReferenceInsertModal,
  TableInsertModal,
} from '../components/InsertModals';
import {
  countWords,
  detectQuickIssues,
  estimateReadingMinutes,
  polishPersianText,
  toPersianDigits,
} from '../lib/persianPolish';
import {
  docStructureToMarkdown,
  ensureDocStructure,
  getOrderedFootnotes,
  makeNodeId,
  tryParsePastedLatexTable,
} from '../lib/docModel';
import { getFontOption } from '../lib/fonts';
import {
  extractImageIdsFromMarkdown,
  getImagesMap,
  saveImageFile,
} from '../lib/imageStore';
import { renderMarkdownToHtml } from '../lib/markdown';
import {
  clearProfileAndAllData,
  createBlankDoc,
  DOCS_KEY,
  downloadTextFile,
  loadActiveDocId,
  loadDocs,
  loadSettings,
  saveActiveDocId,
  saveDocs,
  saveSettings,
  SETTINGS_KEY,
} from '../lib/storage';
import type {
  DocMode,
  DocNode,
  EditorSettings,
  FocusScope,
  FootnoteEntry,
  LocalProfile,
  MeasureWidth,
  ParsedTable,
  ReferenceEntry,
  StoredImage,
  WritingDoc,
} from '../types';

interface WriterPageProps {
  profile: LocalProfile;
  onRenameProfile: (name: string) => void;
  onResetAccount: () => void;
}

const MEASURE_CLASS: Record<MeasureWidth, string> = {
  narrow: 'max-w-[580px]',
  comfortable: 'max-w-[740px]',
  wide: 'max-w-[900px]',
};

export const WriterPage: React.FC<WriterPageProps> = ({
  profile,
  onRenameProfile,
  onResetAccount,
}) => {
  const navigate = useNavigate();
  const [docs, setDocs] = useState<WritingDoc[]>(() => loadDocs());
  const [activeId, setActiveId] = useState<string>(() => loadActiveDocId(loadDocs()));
  const [settings, setSettings] = useState<EditorSettings>(() => loadSettings());

  const [previewMode, setPreviewMode] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [imageModalOpen, setImageModalOpen] = useState(false);
  const [footnoteModalOpen, setFootnoteModalOpen] = useState(false);
  const [referenceModalOpen, setReferenceModalOpen] = useState(false);
  const [tableModalOpen, setTableModalOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [imagesMap, setImagesMap] = useState<Record<string, StoredImage>>({});
  const [chromeQuiet, setChromeQuiet] = useState(false);
  const quietTimerRef = useRef<number | null>(null);
  const [savedAt, setSavedAt] = useState<'dirty' | 'saving' | 'saved'>('saved');

  const [toast, setToast] = useState<{
    msg: string;
    undo?: { title: string; nodes: DocNode[]; footnotes: FootnoteEntry[]; references: ReferenceEntry[] };
  } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const [sprintSec, setSprintSec] = useState<number | null>(null);
  const [sprintRunning, setSprintRunning] = useState(false);

  const editorHandleRef = useRef<RichBlockEditorHandle | null>(null);

  const activeDoc = useMemo(
    () => docs.find((d) => d.id === activeId) || docs[0],
    [docs, activeId],
  );

  const activeStructure = useMemo(
    () => ensureDocStructure(activeDoc),
    [activeDoc],
  );

  const docMode: DocMode = activeDoc.docMode || 'note';

  const showToast = useCallback(
    (
      msg: string,
      undo?: { title: string; nodes: DocNode[]; footnotes: FootnoteEntry[]; references: ReferenceEntry[] },
    ) => {
      setToast({ msg, undo });
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = window.setTimeout(() => setToast(null), undo ? 7000 : 2800);
    },
    [],
  );

  const docsRef = useRef<WritingDoc[]>(docs);
  docsRef.current = docs;
  const settingsRef = useRef<EditorSettings>(settings);
  settingsRef.current = settings;
  const activeIdRef = useRef<string>(activeId);
  activeIdRef.current = activeId;

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', settings.theme);
    document.documentElement.style.setProperty(
      '--editor-font',
      getFontOption(settings.fontFamily).cssFamily,
    );
    saveSettings(settings);
  }, [settings]);

  // SMART IDLE AUTOSAVE: waits 2.5 seconds after user stops typing before writing to localStorage!
  // (Still flushes INSTANTLY on tab switch, refresh, or closing window so zero work is ever lost!)
  const isFirstMountRef = useRef(true);
  useEffect(() => {
    if (isFirstMountRef.current) {
      isFirstMountRef.current = false;
      return;
    }
    setSavedAt('dirty');
    const t = window.setTimeout(() => {
      setSavedAt('saving');
      const ok = saveDocs(docsRef.current);
      window.setTimeout(() => setSavedAt(ok ? 'saved' : 'dirty'), 160);
      if (!ok) showToast('حافظه مرورگر پر شده — لطفاً بکاپ JSON بگیرید.');
    }, 2500);
    return () => window.clearTimeout(t);
  }, [docs, showToast]);

  useEffect(() => {
    saveActiveDocId(activeId);
  }, [activeId]);

  useEffect(() => {
    const flushNow = () => {
      saveDocs(docsRef.current);
      saveSettings(settingsRef.current);
      saveActiveDocId(activeIdRef.current);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushNow();
    };
    window.addEventListener('pagehide', flushNow);
    window.addEventListener('beforeunload', flushNow);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', flushNow);
      window.removeEventListener('beforeunload', flushNow);
      document.removeEventListener('visibilitychange', onVisibility);
      flushNow();
    };
  }, []);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === DOCS_KEY && e.newValue) {
        try {
          const remoteDocs = JSON.parse(e.newValue) as WritingDoc[];
          if (Array.isArray(remoteDocs) && remoteDocs.length > 0) setDocs(remoteDocs);
        } catch {
          // ignore
        }
      } else if (e.key === SETTINGS_KEY && e.newValue) {
        try {
          const remoteSettings = JSON.parse(e.newValue) as Partial<EditorSettings>;
          setSettings((prev) => ({ ...prev, ...remoteSettings }));
        } catch {
          // ignore
        }
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  useEffect(() => {
    const ids = extractImageIdsFromMarkdown(activeDoc.content || '');
    activeStructure.nodes.forEach((n) => {
      if (n.type === 'image' && n.src.startsWith('hiss-img:')) {
        ids.push(n.src.slice('hiss-img:'.length));
      }
    });
    if (ids.length === 0) return;
    let alive = true;
    getImagesMap(ids).then((map) => {
      if (alive) setImagesMap((prev) => ({ ...prev, ...map }));
    });
    return () => {
      alive = false;
    };
  }, [activeDoc.content, activeStructure.nodes, previewMode]);

  useEffect(() => {
    if (!sprintRunning || sprintSec === null) return;
    const id = window.setInterval(() => {
      setSprintSec((prev) => {
        if (prev === null || prev <= 1) {
          setSprintRunning(false);
          showToast('زمان نوشتن تمام شد — یک نفس عمیق بکش.');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [sprintRunning, sprintSec !== null, showToast]);

  useEffect(() => {
    const wake = () => {
      setChromeQuiet(false);
      if (quietTimerRef.current) window.clearTimeout(quietTimerRef.current);
    };
    window.addEventListener('pointermove', wake, { passive: true });
    return () => window.removeEventListener('pointermove', wake);
  }, []);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const handleTypingActivity = useCallback(() => {
    if (quietTimerRef.current) window.clearTimeout(quietTimerRef.current);
    quietTimerRef.current = window.setTimeout(() => {
      if (
        !drawerOpen &&
        !shareOpen &&
        !settingsOpen &&
        !imageModalOpen &&
        !footnoteModalOpen &&
        !referenceModalOpen &&
        !tableModalOpen
      ) {
        setChromeQuiet(true);
      }
    }, 1200);
  }, [drawerOpen, shareOpen, settingsOpen, imageModalOpen, footnoteModalOpen, referenceModalOpen, tableModalOpen]);

  const updateStructure = useCallback(
    (nextNodes: DocNode[], nextFootnotes: FootnoteEntry[], nextRefs: ReferenceEntry[]) => {
      const md = docStructureToMarkdown(nextNodes, nextFootnotes, nextRefs);
      setDocs((prev) =>
        prev.map((d) =>
          d.id === activeDoc.id
            ? {
                ...d,
                nodes: nextNodes,
                footnotes: nextFootnotes,
                references: nextRefs,
                content: md,
                updatedAt: new Date().toISOString(),
              }
            : d,
        ),
      );
    },
    [activeDoc.id],
  );

  const updateActiveMeta = useCallback(
    (patch: Partial<WritingDoc>) => {
      setDocs((prev) =>
        prev.map((d) =>
          d.id === activeDoc.id
            ? { ...d, ...patch, updatedAt: new Date().toISOString() }
            : d,
        ),
      );
    },
    [activeDoc.id],
  );

  const updateSettings = useCallback((patch: Partial<EditorSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const cycleFocusScope = useCallback(() => {
    setSettings((prev) => {
      const next: FocusScope = prev.focusScope === 'off' ? 'paragraph' : 'off';
      showToast(next === 'off' ? 'حالت سکون: خاموش' : 'حالت سکون: پاراگراف فعال');
      return { ...prev, focusScope: next };
    });
  }, [showToast]);

  const handleInsertImage = useCallback(
    (src: string, caption: string, captionPosition: 'top' | 'bottom') => {
      if (src.startsWith('hiss-img:')) {
        const id = src.slice('hiss-img:'.length);
        getImagesMap([id]).then((map) => setImagesMap((prev) => ({ ...prev, ...map })));
      }
      setPreviewMode(false);
      editorHandleRef.current?.insertNodeAfterActive({
        id: makeNodeId('img'),
        type: 'image',
        src,
        caption,
        captionPosition,
      });
      showToast('تصویر با شماره و توضیح اضافه شد.');
    },
    [showToast],
  );

  const handlePasteImage = useCallback(
    async (file: File) => {
      try {
        const saved = await saveImageFile(file);
        setImagesMap((prev) => ({ ...prev, [saved.id]: saved }));
        editorHandleRef.current?.insertNodeAfterActive({
          id: makeNodeId('img'),
          type: 'image',
          src: `hiss-img:${saved.id}`,
          caption: '',
        });
        showToast('تصویر درج شد.');
      } catch (e) {
        showToast(e instanceof Error ? e.message : 'افزودن تصویر ناموفق بود.');
      }
    },
    [showToast],
  );

  const handleInsertTable = useCallback(
    (table: ParsedTable) => {
      setPreviewMode(false);
      editorHandleRef.current?.insertNodeAfterActive({
        id: makeNodeId('tbl'),
        type: 'table',
        table,
      });
      showToast(
        table.style === 'latex'
          ? 'جدول علمی (LaTeX Booktabs) درج شد.'
          : 'جدول درج شد.',
      );
    },
    [showToast],
  );

  const handlePasteLatexTable = useCallback(
    (raw: string) => {
      const parsed = tryParsePastedLatexTable(raw);
      if (parsed) handleInsertTable(parsed);
    },
    [handleInsertTable],
  );

  // Open Footnote modal while keeping exact saved caret right next to selected word!
  const openFootnoteModal = () => {
    editorHandleRef.current?.captureSelection();
    setFootnoteModalOpen(true);
  };

  const openReferenceModal = () => {
    editorHandleRef.current?.captureSelection();
    setReferenceModalOpen(true);
  };

  const handleInsertFootnote = useCallback(
    (noteText: string) => {
      const fnId = makeNodeId('fn');
      const nextFootnotes = [...activeStructure.footnotes, { id: fnId, text: noteText }];
      const md = docStructureToMarkdown(
        activeStructure.nodes,
        nextFootnotes,
        activeStructure.references,
      );
      setDocs((prev) =>
        prev.map((d) =>
          d.id === activeDoc.id
            ? {
                ...d,
                nodes: activeStructure.nodes,
                footnotes: nextFootnotes,
                references: activeStructure.references,
                content: md,
                updatedAt: new Date().toISOString(),
              }
            : d,
        ),
      );
      setPreviewMode(false);
      window.setTimeout(() => {
        editorHandleRef.current?.insertFootnoteRefAtSavedCaret(fnId);
      }, 25);
      showToast('پاورقی دقیقاً کنار کلمه انتخاب‌شده اضافه شد.');
    },
    [activeDoc.id, activeStructure, showToast],
  );

  const handleAddNewReference = useCallback(
    (refText: string) => {
      const refId = makeNodeId('ref');
      const nextRefs = [...activeStructure.references, { id: refId, text: refText }];
      const md = docStructureToMarkdown(activeStructure.nodes, activeStructure.footnotes, nextRefs);
      setDocs((prev) =>
        prev.map((d) =>
          d.id === activeDoc.id
            ? {
                ...d,
                docMode: 'article',
                nodes: activeStructure.nodes,
                footnotes: activeStructure.footnotes,
                references: nextRefs,
                content: md,
                updatedAt: new Date().toISOString(),
              }
            : d,
        ),
      );
      setPreviewMode(false);
      window.setTimeout(() => {
        editorHandleRef.current?.insertReferenceCiteAtSavedCaret(refId);
      }, 25);
      showToast(`منبع [${toPersianDigits(nextRefs.length)}] اضافه و در متن ارجاع داده شد.`);
    },
    [activeDoc.id, activeStructure, showToast],
  );

  const handleCiteExistingRef = useCallback(
    (refId: string) => {
      setPreviewMode(false);
      window.setTimeout(() => {
        editorHandleRef.current?.insertReferenceCiteAtSavedCaret(refId);
      }, 20);
      showToast('ارجاع درون‌متنی اضافه شد.');
    },
    [showToast],
  );

  // Deep Persian Polish across ALL blocks, captions, tables, footnotes, AND references!
  const handlePolish = useCallback(() => {
    const prevTitle = activeDoc.title;
    const prevNodes = activeStructure.nodes;
    const prevFootnotes = activeStructure.footnotes;
    const prevRefs = activeStructure.references;
    const opts = { digitStyle: settings.digitStyle };

    let hs = 0, tn = 0, ar = 0, qt = 0, el = 0, pt = 0, sp = 0, dg = 0;
    const repeated = new Set<string>();
    const run = (str: string) => {
      const res = polishPersianText(str, opts);
      hs += res.halfSpaces;
      tn += res.tanween;
      ar += res.arabicChars;
      qt += res.quotes;
      el += res.ellipsis;
      pt += res.punctuation;
      sp += res.spaces;
      dg += res.digits;
      res.repeatedWords.forEach((w) => repeated.add(w));
      return res.text;
    };

    const nextTitle = run(prevTitle);
    const nextNodes: DocNode[] = prevNodes.map((n) => {
      if (n.type === 'paragraph' || n.type === 'heading' || n.type === 'blockquote') {
        return { ...n, text: run(n.text) };
      }
      if (n.type === 'image') return { ...n, caption: run(n.caption) };
      if (n.type === 'table') {
        return {
          ...n,
          table: {
            ...n.table,
            caption: run(n.table.caption),
            headers: n.table.headers.map(run),
            rows: n.table.rows.map((r) => r.map(run)),
          },
        };
      }
      return n;
    });
    const nextFootnotes = prevFootnotes.map((f) => ({ ...f, text: run(f.text) }));
    const nextRefs = prevRefs.map((r) => ({ ...r, text: run(r.text) }));

    const total = hs + tn + ar + qt + el + pt + sp + dg;
    if (total === 0) {
      showToast(
        repeated.size > 0
          ? `متن تمیز است. کلمات تکراری: ${Array.from(repeated).slice(0, 3).join('، ')}`
          : 'متن کاملاً تمیز و استاندارد است.',
      );
      return;
    }

    const md = docStructureToMarkdown(nextNodes, nextFootnotes, nextRefs);
    setDocs((prev) =>
      prev.map((d) =>
        d.id === activeDoc.id
          ? {
              ...d,
              title: nextTitle,
              nodes: nextNodes,
              footnotes: nextFootnotes,
              references: nextRefs,
              content: md,
              updatedAt: new Date().toISOString(),
            }
          : d,
      ),
    );

    const parts: string[] = [];
    if (hs) parts.push(`${toPersianDigits(hs)} نیم‌فاصله`);
    if (tn) parts.push(`${toPersianDigits(tn)} تنوین`);
    if (ar) parts.push(`${toPersianDigits(ar)} حرف عربی`);
    if (qt) parts.push(`${toPersianDigits(qt)} گیومه`);
    if (el) parts.push(`${toPersianDigits(el)} سه‌نقطه`);
    if (pt) parts.push(`${toPersianDigits(pt)} نگارش`);
    if (sp) parts.push(`${toPersianDigits(sp)} فاصله اضافه`);
    if (dg) parts.push(`${toPersianDigits(dg)} عدد`);
    if (repeated.size > 0) parts.push(`تکراری: ${Array.from(repeated).slice(0, 2).join('، ')}`);

    showToast(`اصلاح شد: ${parts.join(' · ')}`, {
      title: prevTitle,
      nodes: prevNodes,
      footnotes: prevFootnotes,
      references: prevRefs,
    });
  }, [activeDoc.id, activeDoc.title, activeStructure, settings.digitStyle, showToast]);

  const handleCreateDoc = useCallback(() => {
    const fresh = createBlankDoc('');
    fresh.docMode = docMode;
    setDocs((prev) => [fresh, ...prev]);
    setActiveId(fresh.id);
    setPreviewMode(false);
    window.setTimeout(() => editorHandleRef.current?.focusFirstBlock(), 60);
  }, [docMode]);

  const handlePrintPdf = useCallback(() => {
    if (!previewMode) setPreviewMode(true);
    window.setTimeout(() => window.print(), 180);
  }, [previewMode]);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
      else await document.exitFullscreen();
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.shiftKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        cycleFocusScope();
      } else if (mod && e.shiftKey && e.key.toLowerCase() === 't') {
        e.preventDefault();
        setSettings((p) => {
          const next = !p.typewriterMode;
          showToast(next ? 'حالت ماشین‌تحریر روشن شد.' : 'حالت ماشین‌تحریر خاموش شد.');
          return { ...p, typewriterMode: next };
        });
      } else if (mod && e.shiftKey && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        handlePolish();
      } else if (mod && e.shiftKey && e.key.toLowerCase() === 'e') {
        e.preventDefault();
        setDrawerOpen((v) => !v);
      } else if (mod && e.key === 'Enter') {
        e.preventDefault();
        setPreviewMode((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cycleFocusScope, handlePolish, showToast]);

  const wordCount = useMemo(() => countWords(activeDoc.content || ''), [activeDoc.content]);
  const charCount = (activeDoc.content || '').length;
  const readingMins = estimateReadingMinutes(wordCount);
  const quickIssues = useMemo(
    () => detectQuickIssues(`${activeDoc.title || ''}\n${activeDoc.content || ''}`),
    [activeDoc.title, activeDoc.content],
  );
  const goalPct = Math.min(100, Math.round((wordCount / Math.max(1, activeDoc.wordGoal || 500)) * 100));
  const nextFnNumber = useMemo(
    () => getOrderedFootnotes(activeStructure.nodes, activeStructure.footnotes).ordered.length + 1,
    [activeStructure.nodes, activeStructure.footnotes],
  );

  const renderedHtml = useMemo(
    () => renderMarkdownToHtml(activeDoc.content || '', imagesMap),
    [activeDoc.content, imagesMap],
  );

  const toggleSprint = () => {
    if (sprintSec === null || sprintSec === 0) {
      setSprintSec(25 * 60);
      setSprintRunning(true);
      showToast('تایمر ۲۵ دقیقه‌ای نوشتن شروع شد.');
    } else {
      setSprintRunning((r) => !r);
    }
  };

  if (!activeDoc) return null;

  const isChromeDimmed = chromeQuiet && !previewMode;
  const currentFontLabel = getFontOption(settings.fontFamily).labelFa;

  return (
    <div className="paper-grain relative min-h-screen flex flex-col">
      {/* Hairline Writing-Goal Progress Bar */}
      <div className="no-print fixed top-0 inset-x-0 h-[2px] z-40 bg-transparent pointer-events-none">
        <div
          className="h-full transition-all duration-500 ease-out"
          style={{ width: `${goalPct}%`, backgroundColor: 'var(--accent)', opacity: wordCount > 0 ? 0.68 : 0 }}
        />
      </div>

      {/* Whisper Top Bar — ALWAYS clean & zero-overflow across 390px / 768px / 862px / Desktop! */}
      <header
        className={`no-print sticky top-0 z-30 h-14 px-3 sm:px-6 flex items-center justify-between gap-2 transition-opacity duration-500 ${
          isChromeDimmed ? 'opacity-20 hover:opacity-100' : 'opacity-100'
        }`}
        style={{
          backgroundColor: 'color-mix(in srgb, var(--bg) 90%, transparent)',
          backdropFilter: 'blur(8px)',
        }}
      >
        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          <button
            onClick={() => setDrawerOpen(true)}
            title="نوشته‌های من (Ctrl+Shift+E)"
            className="p-2 rounded-xl text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
          >
            <PanelRight className="w-[18px] h-[18px]" />
          </button>
          <BrandLogo size="sm" />

          {/* Mode Toggle: نوشتن متن / نوشتن مقاله */}
          <div className="hidden md:flex items-center rounded-full bg-[var(--surface-subtle)] p-0.5 mr-1 text-[11px]">
            <button
              onClick={() => updateActiveMeta({ docMode: 'note' })}
              className={`rounded-full px-2.5 py-1 font-medium transition-all cursor-pointer ${
                docMode === 'note'
                  ? 'bg-[var(--bg-elevated)] text-[var(--ink)] shadow-sm font-bold'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
              }`}
            >
              نوشتن متن
            </button>
            <button
              onClick={() => {
                updateActiveMeta({ docMode: 'article' });
                showToast('حالت مقاله فعال شد — بخش منابع و ارجاع درگ‌انددراپ باز است.');
              }}
              className={`rounded-full px-2.5 py-1 font-medium transition-all cursor-pointer ${
                docMode === 'article'
                  ? 'bg-[var(--bg-elevated)] text-[var(--accent)] shadow-sm font-bold'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
              }`}
            >
              نوشتن مقاله
            </button>
          </div>

          <button
            onClick={handleCreateDoc}
            title="نوشته جدید"
            className="hidden lg:inline-flex p-1.5 rounded-lg text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>

        {/* Always-visible compact utility cluster: Polish, Preview, Export, Fullscreen(lg), Settings, Account */}
        <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
          <button
            onClick={handlePolish}
            title="اصلاح هوشمند فارسی (Ctrl+Shift+P)"
            className="relative inline-flex items-center gap-1 rounded-xl px-2 py-1.5 text-[11px] font-medium text-[var(--ink)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
          >
            <Sparkles className="w-[16px] h-[16px] text-[var(--accent)]" />
            <span className="hidden lg:inline">اصلاح</span>
            {quickIssues > 0 && (
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] absolute top-1.5 right-1.5" />
            )}
          </button>

          <button
            onClick={() => setPreviewMode((v) => !v)}
            title={previewMode ? 'بازگشت به ویرایش (Ctrl+Enter)' : 'پیش‌نمایش خواندن و چاپ (Ctrl+Enter)'}
            className={`p-2 rounded-xl transition-all cursor-pointer ${
              previewMode
                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-hover)]'
            }`}
          >
            {previewMode ? <PenLine className="w-[16px] h-[16px]" /> : <Eye className="w-[16px] h-[16px]" />}
          </button>

          <button
            onClick={() => setShareOpen(true)}
            title="خروجی Word، PDF و لینک انتشار"
            className="p-2 rounded-xl text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
          >
            <Share2 className="w-[16px] h-[16px]" />
          </button>

          <button
            onClick={toggleFullscreen}
            title="تمام‌صفحه"
            className="hidden lg:inline-flex p-2 rounded-xl text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
          >
            {isFullscreen ? <Minimize2 className="w-[16px] h-[16px]" /> : <Maximize2 className="w-[16px] h-[16px]" />}
          </button>

          <button
            onClick={() => setSettingsOpen((v) => !v)}
            title="فونت، رنگ کاغذ و تنظیمات"
            className="p-2 rounded-xl text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
          >
            <SlidersHorizontal className="w-[16px] h-[16px]" />
          </button>

          <button
            onClick={() => setAccountOpen(true)}
            title={`حساب محلی: ${profile.name}`}
            className="inline-flex items-center gap-1 rounded-full bg-[var(--surface-subtle)] hover:bg-[var(--surface-hover)] p-2 sm:px-2.5 sm:py-1.5 text-[11px] font-bold text-[var(--ink)] transition-colors cursor-pointer shrink-0 mr-0.5"
          >
            <User className="w-3.5 h-3.5 text-[var(--accent)]" />
            <span className="hidden md:inline max-w-[78px] truncate">{profile.name}</span>
          </button>
        </div>
      </header>

      {/* Mobile & Compact Tablet Mode Switch Pill */}
      <div className="no-print md:hidden flex justify-center pt-2 px-4">
        <div className="inline-flex items-center rounded-full bg-[var(--surface-subtle)] p-0.5 text-[11px]">
          <button
            onClick={() => updateActiveMeta({ docMode: 'note' })}
            className={`rounded-full px-3 py-1 font-medium cursor-pointer ${
              docMode === 'note' ? 'bg-[var(--bg-elevated)] text-[var(--ink)] font-bold shadow-sm' : 'text-[var(--ink-muted)]'
            }`}
          >
            نوشتن متن
          </button>
          <button
            onClick={() => updateActiveMeta({ docMode: 'article' })}
            className={`rounded-full px-3 py-1 font-medium cursor-pointer ${
              docMode === 'article' ? 'bg-[var(--bg-elevated)] text-[var(--accent)] font-bold shadow-sm' : 'text-[var(--ink-muted)]'
            }`}
          >
            نوشتن مقاله
          </button>
        </div>
      </div>

      {/* Toast Notification */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="no-print fixed top-16 left-1/2 -translate-x-1/2 z-50 max-w-[92vw] flex items-center gap-3 rounded-2xl sm:rounded-full border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-4 py-2 text-xs font-medium text-[var(--ink)] shadow-lg"
          >
            <span className="truncate">{toast.msg}</span>
            {toast.undo && (
              <button
                onClick={() => {
                  const u = toast.undo!;
                  const md = docStructureToMarkdown(u.nodes, u.footnotes, u.references);
                  setDocs((prev) =>
                    prev.map((d) =>
                      d.id === activeDoc.id
                        ? { ...d, title: u.title, nodes: u.nodes, footnotes: u.footnotes, references: u.references, content: md }
                        : d,
                    ),
                  );
                  setToast(null);
                }}
                className="shrink-0 inline-flex items-center gap-1 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] px-2.5 py-0.5 font-bold cursor-pointer hover:opacity-80"
              >
                <Undo2 className="w-3 h-3" />
                برگرداندن
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Visual Writing Sheet — extra bottom breathing room so floating dock NEVER covers content */}
      <main className="relative z-10 flex-1 w-full px-5 sm:px-8 pt-8 sm:pt-14 pb-24">
        <div
          dir="rtl"
          className={`print-sheet mx-auto text-right transition-all duration-300 ${MEASURE_CLASS[settings.measureWidth]}`}
        >
          {previewMode ? (
            <>
              {activeDoc.title.trim() && (
                <h1 className="font-editor text-3xl sm:text-4xl font-bold leading-snug text-right text-[var(--ink)] mb-8 pb-5 border-b border-[var(--border)]">
                  {activeDoc.title}
                </h1>
              )}
              <article
                className="quiet-prose text-right pb-28"
                dangerouslySetInnerHTML={{
                  __html:
                    renderedHtml ||
                    '<p style="opacity:0.45">هنوز متنی برای نمایش وجود ندارد.</p>',
                }}
              />
            </>
          ) : (
            <>
              <input
                type="text"
                dir="rtl"
                value={activeDoc.title}
                onChange={(e) => {
                  updateActiveMeta({ title: e.target.value });
                  handleTypingActivity();
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    editorHandleRef.current?.focusFirstBlock();
                  }
                }}
                style={{
                  opacity: settings.focusScope !== 'off' ? 0.2 : 1,
                  transition: 'opacity 0.28s ease',
                }}
                placeholder="عنوان..."
                className="font-editor w-full bg-transparent outline-none text-right text-2xl sm:text-[32px] font-bold leading-snug text-[var(--ink)] placeholder:text-[var(--ink-faint)] mb-6"
              />

              <RichBlockEditor
                key={activeDoc.id}
                ref={editorHandleRef}
                docMode={docMode}
                nodes={activeStructure.nodes}
                footnotes={activeStructure.footnotes}
                references={activeStructure.references}
                imagesMap={imagesMap}
                focusScope={settings.focusScope}
                typewriterMode={settings.typewriterMode}
                fontScale={settings.fontScale}
                onChange={updateStructure}
                onRequestAddReference={openReferenceModal}
                onPasteImage={handlePasteImage}
                onPasteLatexTable={handlePasteLatexTable}
                onTypingActivity={handleTypingActivity}
              />
            </>
          )}
        </div>
      </main>

      {/* Unified Docked Writing & Insert Strip (No clipping at 390px, 768px, 862px, or Desktop!) */}
      {!previewMode && (
        <div
          className={`no-print fixed bottom-10 inset-x-0 z-20 flex justify-center px-3 pointer-events-none transition-opacity duration-500 ${
            isChromeDimmed ? 'opacity-25 hover:opacity-100' : 'opacity-100'
          }`}
        >
          <div className="no-scrollbar pointer-events-auto max-w-full overflow-x-auto inline-flex items-center gap-0 sm:gap-0.5 rounded-full border border-[var(--border)] bg-[var(--bg-elevated)]/96 backdrop-blur-md px-1.5 sm:px-2.5 py-1 sm:py-1.5 shadow-[0_8px_28px_-12px_rgba(30,26,20,0.3)]">
            {/* Insert Group: Image, Footnote, Table, Reference */}
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setImageModalOpen(true)}
              title="درج تصویر و شماره/توضیح"
              className="p-1.5 rounded-full text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer shrink-0"
            >
              <ImagePlus className="w-[15px] h-[15px] sm:w-4 sm:h-4" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                editorHandleRef.current?.captureSelection();
              }}
              onClick={openFootnoteModal}
              title="درج پاورقی (دقیقاً کنار کلمه انتخاب‌شده)"
              className="p-1.5 rounded-full text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer shrink-0"
            >
              <BookMarked className="w-[15px] h-[15px] sm:w-4 sm:h-4" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setTableModalOpen(true)}
              title="درج جدول تعاملی عادی یا LaTeX"
              className="p-1.5 rounded-full text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer shrink-0"
            >
              <Table2 className="w-[15px] h-[15px] sm:w-4 sm:h-4" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                editorHandleRef.current?.captureSelection();
              }}
              onClick={openReferenceModal}
              title="درج منبع / ارجاع درون‌متنی [۱]"
              className={`inline-flex items-center gap-1 rounded-full p-1.5 sm:px-2 sm:py-1 text-[11px] font-medium transition-colors cursor-pointer shrink-0 ${
                docMode === 'article'
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-bold'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-hover)]'
              }`}
            >
              <Quote className="w-[15px] h-[15px] sm:w-3.5 sm:h-3.5" />
              <span className="hidden sm:inline">منبع</span>
            </button>

            <span className="w-px h-3.5 sm:h-4 bg-[var(--border)] mx-0.5 sm:mx-1 shrink-0" />

            {/* Formatting Group: Bold, Italic, Lists, Indent */}
            {[
              { cmd: 'bold' as const, icon: Bold, title: 'ضخیم (Ctrl+B)' },
              { cmd: 'italic' as const, icon: Italic, title: 'مورب (Ctrl+I)' },
              { cmd: 'ul' as const, icon: List, title: 'لیست نقطه‌ای (تا ۳ لایه با Tab)' },
              { cmd: 'ol' as const, icon: ListOrdered, title: 'لیست شمارشی (تا ۳ لایه با Tab)' },
              { cmd: 'indent' as const, icon: IndentIncrease, title: 'تورفتگی (Tab)' },
              { cmd: 'outdent' as const, icon: IndentDecrease, title: 'برگشت (Shift+Tab)' },
            ].map((b) => (
              <button
                key={b.cmd}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  editorHandleRef.current?.captureSelection();
                }}
                onClick={() => editorHandleRef.current?.execFormat(b.cmd)}
                title={b.title}
                className="p-1.5 rounded-full text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer shrink-0"
              >
                <b.icon className="w-[14px] h-[14px] sm:w-3.5 sm:h-3.5" />
              </button>
            ))}

            <span className="w-px h-3.5 sm:h-4 bg-[var(--border)] mx-0.5 sm:mx-1 shrink-0" />

            {/* Focus & Typewriter Mode */}
            <button
              type="button"
              onClick={cycleFocusScope}
              title="حالت سکون (Ctrl+Shift+F)"
              className={`inline-flex items-center gap-1 rounded-full p-1.5 sm:px-2 sm:py-1 text-[11px] font-medium transition-colors cursor-pointer shrink-0 ${
                settings.focusScope !== 'off'
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-bold'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-hover)]'
              }`}
            >
              <Focus className="w-[15px] h-[15px] sm:w-3.5 sm:h-3.5" />
              <span className="hidden sm:inline">
                {settings.focusScope !== 'off' ? 'سکون: روشن' : 'سکون'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                const next = !settings.typewriterMode;
                updateSettings({ typewriterMode: next });
                showToast(
                  next
                    ? 'حالت ماشین‌تحریر روشن شد — خط تایپ وسط صفحه ثابت می‌ماند.'
                    : 'حالت ماشین‌تحریر خاموش شد.',
                );
                if (next) {
                  window.setTimeout(() => editorHandleRef.current?.centerActiveCaretNow(), 80);
                }
              }}
              title="حالت ماشین‌تحریر (Ctrl+Shift+T)"
              className={`p-1.5 rounded-full transition-colors cursor-pointer shrink-0 ${
                settings.typewriterMode
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-bold'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-hover)]'
              }`}
            >
              <AlignVerticalJustifyCenter className="w-[15px] h-[15px] sm:w-3.5 sm:h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Whisper Bottom Status Bar */}
      <footer
        className={`no-print fixed bottom-0 inset-x-0 z-20 px-4 sm:px-6 h-11 flex items-center justify-between text-[11px] text-[var(--ink-muted)] transition-opacity duration-500 persian-nums ${
          isChromeDimmed ? 'opacity-20 hover:opacity-100' : 'opacity-100'
        }`}
        style={{ background: 'linear-gradient(to top, var(--bg) 68%, transparent)' }}
      >
        <div className="flex items-center gap-3">
          <span>{toPersianDigits(wordCount)} کلمه</span>
          <span className="hidden sm:inline opacity-50">·</span>
          <span className="hidden sm:inline">{toPersianDigits(charCount)} نویسه</span>
          <span className="opacity-50">·</span>
          <span>{readingMins === 0 ? 'کمتر از ۱' : toPersianDigits(readingMins)} دقیقه</span>
          {quickIssues > 0 && !previewMode && (
            <>
              <span className="opacity-50 hidden md:inline">·</span>
              <button
                onClick={handlePolish}
                className="hidden md:inline-flex items-center gap-1 text-[var(--accent)] hover:underline cursor-pointer"
              >
                {toPersianDigits(quickIssues)} نکته نگارشی
              </button>
            </>
          )}
        </div>

        <div className="flex items-center gap-2.5 sm:gap-3">
          <button
            onClick={() => setSettingsOpen(true)}
            className="hidden sm:inline hover:text-[var(--ink)] cursor-pointer"
            title="تغییر فونت"
          >
            {currentFontLabel}
          </button>
          <span className="hidden sm:inline opacity-50">·</span>
          <button
            onClick={toggleSprint}
            onDoubleClick={() => {
              setSprintSec(null);
              setSprintRunning(false);
            }}
            title="تایمر ۲۵ دقیقه‌ای (دبل‌کلیک برای پاک کردن)"
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 transition-colors cursor-pointer ${
              sprintRunning
                ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-bold'
                : 'hover:bg-[var(--surface-hover)]'
            }`}
          >
            <Clock className="w-3 h-3" />
            {sprintSec !== null
              ? `${toPersianDigits(String(Math.floor(sprintSec / 60)).padStart(2, '0'))}:${toPersianDigits(
                  String(sprintSec % 60).padStart(2, '0'),
                )}`
              : 'تایمر'}
          </button>
          <span className="opacity-50">·</span>
          <span className="opacity-80">
            {savedAt === 'dirty'
              ? 'در انتظار مکث…'
              : savedAt === 'saving'
              ? 'در حال ذخیره…'
              : 'ذخیره شد ✓'}
          </span>
        </div>
      </footer>

      {/* Drawers & Modals */}
      <DocumentsDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        docs={docs}
        activeId={activeDoc.id}
        onSelect={(id) => {
          setActiveId(id);
          setPreviewMode(false);
        }}
        onCreate={handleCreateDoc}
        onTogglePin={(id) =>
          setDocs((prev) =>
            prev.map((d) => (d.id === id ? { ...d, pinned: !d.pinned } : d)),
          )
        }
        onDuplicate={(id) => {
          const orig = docs.find((d) => d.id === id);
          if (!orig) return;
          const copy = createBlankDoc(orig.title ? `${orig.title} (کپی)` : 'کپی نوشته');
          copy.docMode = orig.docMode;
          copy.content = orig.content;
          copy.nodes = orig.nodes ? JSON.parse(JSON.stringify(orig.nodes)) : undefined;
          copy.footnotes = orig.footnotes ? JSON.parse(JSON.stringify(orig.footnotes)) : undefined;
          copy.references = orig.references ? JSON.parse(JSON.stringify(orig.references)) : undefined;
          setDocs((prev) => [copy, ...prev]);
          setActiveId(copy.id);
          showToast('کپی ساخته شد.');
        }}
        onDelete={(id) => {
          setDocs((prev) => {
            const next = prev.filter((d) => d.id !== id);
            if (id === activeId && next.length > 0) setActiveId(next[0].id);
            return next;
          });
        }}
        onExportBackup={() => {
          downloadTextFile(
            `hissclub-backup-${new Date().toISOString().slice(0, 10)}.json`,
            JSON.stringify(docs, null, 2),
            'application/json;charset=utf-8',
          );
          showToast('فایل بکاپ دانلود شد.');
        }}
        onImportBackup={(file) => {
          const reader = new FileReader();
          reader.onload = () => {
            try {
              const parsed = JSON.parse(String(reader.result)) as WritingDoc[];
              if (!Array.isArray(parsed) || parsed.length === 0) throw new Error();
              setDocs(parsed);
              setActiveId(parsed[0].id);
              showToast(`${toPersianDigits(parsed.length)} نوشته بازیابی شد.`);
            } catch {
              showToast('فایل بکاپ معتبر نیست.');
            }
          };
          reader.readAsText(file);
        }}
      />

      <ImageInsertModal
        open={imageModalOpen}
        onClose={() => setImageModalOpen(false)}
        onInsert={handleInsertImage}
      />

      <FootnoteInsertModal
        open={footnoteModalOpen}
        nextNumber={nextFnNumber}
        onClose={() => setFootnoteModalOpen(false)}
        onInsert={handleInsertFootnote}
      />

      <ReferenceInsertModal
        open={referenceModalOpen}
        references={activeStructure.references}
        onClose={() => setReferenceModalOpen(false)}
        onSelectExisting={handleCiteExistingRef}
        onAddNew={handleAddNewReference}
      />

      <TableInsertModal
        open={tableModalOpen}
        onClose={() => setTableModalOpen(false)}
        onInsert={handleInsertTable}
      />

      <ShareExportModal
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        doc={activeDoc}
        theme={settings.theme}
        fontFamily={settings.fontFamily}
        onPrintPdf={handlePrintPdf}
        onPublished={(slug) => updateActiveMeta({ publishedSlug: slug })}
        onNotify={(msg) => showToast(msg)}
      />

      <SettingsPopover
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        onChange={updateSettings}
        wordGoal={activeDoc.wordGoal || 500}
        onWordGoalChange={(n) => updateActiveMeta({ wordGoal: n })}
      />

      <LocalAccountModal
        open={accountOpen}
        onClose={() => setAccountOpen(false)}
        profile={profile}
        noteCount={docs.length}
        totalWords={docs.reduce((sum, d) => sum + countWords(d.content || ''), 0)}
        onRename={(newName) => {
          onRenameProfile(newName);
          showToast(`نام حساب محلی به «${newName}» تغییر کرد.`);
        }}
        onExportBackup={() => {
          downloadTextFile(
            `hissclub-backup-${new Date().toISOString().slice(0, 10)}.json`,
            JSON.stringify(docs, null, 2),
            'application/json;charset=utf-8',
          );
          showToast('فایل بکاپ کامل دانلود شد.');
        }}
        onDeleteAllNotes={() => {
          const fresh = createBlankDoc('');
          setDocs([fresh]);
          setActiveId(fresh.id);
          saveDocs([fresh]);
          showToast('همه نوشته‌ها حذف شدند.');
        }}
        onResetAccount={() => {
          clearProfileAndAllData();
          onResetAccount();
        }}
        onOpenLanding={() => {
          // Force immediate sync save before exiting to landing page so zero keystrokes are lost!
          saveDocs(docsRef.current);
          saveSettings(settingsRef.current);
          saveActiveDocId(activeIdRef.current);
          navigate('/welcome');
        }}
      />
    </div>
  );
};
