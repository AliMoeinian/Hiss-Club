import { ProposalEditor } from '../components/ProposalEditor';
import proposalForm from '../proposal.json';
import { degrees } from '../types';
import {boot,useLibrary} from '../lib/useLibrary'
import type {Library} from '../lib/library'
import {Recovery} from '../components/Recovery'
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
  Type,
  LogOut,
  ListTree,
  SpellCheck2,
} from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { RichBlockEditor, type RichBlockEditorHandle } from '../components/RichBlockEditor';
import { SpellcheckPanel } from '../components/SpellcheckPanel';
import { useSpellcheck, type SpellBlockInput } from '../lib/useSpellcheck';
import {
  applyBatchSpellFixes, applySpellFix, barePersian, MAX_IGNORED_WORDS, MAX_IGNORED_WORD_LENGTH, type SpellIssue,
} from '../lib/spellcheck';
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
  findPolishDiffRanges,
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
import { getFontOption, PERSIAN_FONTS } from '../lib/fonts';
import {
  extractImageIdsFromMarkdown,
  getImagesMap,
  saveImageFile,
} from '../lib/imageStore';
import { renderMarkdownToHtml } from '../lib/markdown';
import {
  createBlankDoc,
  loadActiveDocId,
  loadSettings,
  saveActiveDocId,
  saveSettings,
} from '../lib/storage';
import type {
  DocMode,
  DocNode,
  EditorSettings,
  FocusScope,
  FontFamilyId,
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
  onRenameProfile: (name: string, degree?: LocalProfile['degree']) => void;
  onResetAccount: () => void;
  onExitToLanding?: () => void;
}

const MEASURE_CLASS: Record<MeasureWidth, string> = {
  narrow: 'max-w-[580px]',
  comfortable: 'max-w-[740px]',
  wide: 'max-w-[900px]',
};

export function WriterPage(props:WriterPageProps){
  const [state,setState]=useState<Library|null>(null)
  const [failed,setFailed]=useState(false)
  useEffect(()=>{
    let active=true
    boot().then(data=>{if(active)setState(data)}).catch(()=>{if(active)setFailed(true)})
    return ()=>{active=false}
  },[])
  if(failed)return <Recovery/>
  return state?<Workspace {...props} initial={state}/>:<p role="status">در حال خواندن نوشته‌ها…</p>
}

const EMPTY_WORDS: string[] = [];
const NODE_WORD_CACHE = new WeakMap<DocNode, number>();
const ENTRY_WORD_CACHE = new WeakMap<FootnoteEntry | ReferenceEntry, number>();

function countSingleNodeWords(node: DocNode): number {
  const cached = NODE_WORD_CACHE.get(node);
  if (cached !== undefined) return cached;
  let total = 0;
  if (node.type === 'paragraph' || node.type === 'heading' || node.type === 'blockquote') {
    total = countWords(node.text);
  } else if (node.type === 'image') {
    total = countWords(node.caption);
  } else if (node.type === 'table') {
    total =
      countWords(node.table.caption) +
      node.table.headers.reduce((s, h) => s + countWords(h), 0) +
      node.table.rows.reduce((s, r) => s + r.reduce((rs, c) => rs + countWords(c), 0), 0);
  }
  NODE_WORD_CACHE.set(node, total);
  return total;
}

function countEntryWords(entry: FootnoteEntry | ReferenceEntry): number {
  const cached = ENTRY_WORD_CACHE.get(entry);
  if (cached !== undefined) return cached;
  const total = countWords(entry.text);
  ENTRY_WORD_CACHE.set(entry, total);
  return total;
}

function buildProposalPatch(proposal: NonNullable<WritingDoc['proposal']>, fields: Record<string, string>) {
  return {
    proposal: { ...proposal, fields },
    title: fields.title?.trim() || 'پروپوزال ' + degrees[proposal.degree],
    content: Array.from({ length: proposal.degree === 'bachelor' ? 5 : 10 }, (_, i) => fields['answer' + i])
      .filter(Boolean)
      .join('\n'),
  };
}

const Workspace:React.FC<WriterPageProps & {initial:Library}>=({
  initial,
  profile,
  onRenameProfile,
  onResetAccount,
  onExitToLanding,
}) => {
  const navigate = useNavigate();
  const [settings,setSettings]=useState(loadSettings)
  const library=useLibrary(initial,settings,setSettings)
  const {docs,setDocs,savedAt}=library
  const [activeId,setActiveId]=useState(()=>loadActiveDocId(initial.docs))
  const [settingsError,setSettingsError]=useState(false)

  const [previewMode, setPreviewMode] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [spellOpen, setSpellOpen] = useState(false);
  const [imageModalOpen, setImageModalOpen] = useState(false);
  const [footnoteModalOpen, setFootnoteModalOpen] = useState(false);
  const [referenceModalOpen, setReferenceModalOpen] = useState(false);
  const [tableModalOpen, setTableModalOpen] = useState(false);
  const [fontPickerOpen, setFontPickerOpen] = useState(false);
  const [sectionPickerOpen, setSectionPickerOpen] = useState(false);
  const [selectionFont, setSelectionFont] = useState<FontFamilyId | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [imagesMap, setImagesMap] = useState<Record<string, StoredImage>>({});
  const [chromeQuiet, setChromeQuiet] = useState(false);
  const quietTimerRef = useRef<number | null>(null);
  const [toast, setToast] = useState<{
    msg: string;
    undo?: {
      id: string;
      expected: string;
      expectedTitle: string;
      title: string;
      nodes: DocNode[];
      footnotes: FootnoteEntry[];
      references: ReferenceEntry[];
      proposalFields?: Record<string, string>;
      expectedProposal?: string;
    };
    restoreDoc?: WritingDoc;
  } | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const [polishHighlights, setPolishHighlights] = useState<{
    nonce: number;
    byNodeId: Record<string, Array<[number, number]>>;
  } | null>(null);
  const [polishTitleFlash, setPolishTitleFlash] = useState(false);
  const polishHighlightTimerRef = useRef<number | null>(null);

  const [sprintSec, setSprintSec] = useState<number | null>(null);
  const [sprintRunning, setSprintRunning] = useState(false);

  const editorHandleRef = useRef<RichBlockEditorHandle | null>(null);

  const visibleDocs = useMemo(() => profile.degree ? docs : docs.filter(d => !d.proposal), [docs, profile.degree]);
  const selected = visibleDocs.find(d => d.id === activeId);
  const fallback = useMemo(() => selected || visibleDocs.find(d => !d.proposal && d.docMode !== 'article')
    || (profile.degree ? visibleDocs[0] : undefined) || createBlankDoc(), [selected,visibleDocs,profile.degree]);
  const activeDoc = selected ?? fallback;
  useEffect(() => {
    if (selected || library.busy) return;
    if (!visibleDocs.includes(fallback)) {
      setDocs(prev => prev.some(d => !d.proposal && d.docMode !== 'article') ? prev : [fallback,...prev]);
    }
    setPreviewMode(false);
    window.scrollTo(0,0);
  }, [selected, visibleDocs, fallback, library.busy, setDocs]);

  const currentDocId=useRef(activeDoc.id)
  currentDocId.current=activeDoc.id
  const activeStructure = useMemo(
    () => activeDoc.proposal ? { nodes: [], references: [], footnotes: [] } : ensureDocStructure(activeDoc),
    [activeDoc],
  );

  const proposal = activeDoc.proposal;
  const docMode: DocMode = activeDoc.docMode || 'note';
  const ignoredWords = activeDoc.ignoredWords || EMPTY_WORDS;
  const spellBlocks = useMemo<SpellBlockInput[]>(() => {
    if (!settings.spellcheck || previewMode) return [];
    if (proposal) {
      const f = proposal.fields;
      const isB = proposal.degree === 'bachelor';
      const qs = isB ? proposalForm.b : proposalForm.g;
      const list: SpellBlockInput[] = [];
      const addField = (id: string, label: string) => {
        const val = f[id];
        if (val && val.trim()) list.push({ id, text: val, label });
      };
      addField('title', 'عنوان فارسی');
      addField('faculty', 'دانشکده');
      if (!isB) addField('field', 'رشته');
      addField('major', 'گرایش');
      if (isB) {
        addField('opinion', 'نظر استادان راهنما');
        addField('conditions', 'شرایط یا دلایل');
      }
      const refIdx = qs.length - 1;
      qs.forEach((q, i) => {
        if (!isB && i === 8) return; // timetable matrix
        if (i === refIdx) return; // bibliography entries contain author surnames/publishers
        const shortLabel = q.replace(/^[0-9۰-۹]+ـ\s*/, '').replace(/:$/, '').slice(0, 32);
        addField('answer' + i, shortLabel);
      });
      Object.keys(f)
        .filter((k) => /^caption\d+$/.test(k))
        .forEach((k) => addField(k, `عنوان/زیرنویس ${toPersianDigits(k.slice(7))}`));
      Object.keys(f)
        .filter((k) => /^fn\d+$/.test(k))
        .forEach((k) => addField(k, `پاورقی [^${k.slice(2)}]`));
      return list;
    }
    const list: SpellBlockInput[] = [];
    if (activeDoc.title.trim()) {
      list.push({ id: '__title__', text: activeDoc.title, label: 'عنوان نوشته' });
    }
    for (const n of activeStructure.nodes) {
      if (n.type === 'paragraph' || n.type === 'heading' || n.type === 'blockquote') {
        const label =
          n.type === 'heading' ? 'تیتر بخش' : n.type === 'blockquote' ? 'نقل‌قول' : 'متن';
        list.push({ id: n.id, text: n.text, label });
      }
    }
    return list;
  }, [settings.spellcheck, previewMode, proposal, activeDoc.title, activeStructure.nodes]);

  const spell = useSpellcheck(
    Boolean(settings.spellcheck && !previewMode),
    spellBlocks,
    Boolean(settings.spellcheckInformal),
    ignoredWords,
  );

  const showToast = useCallback(
    (
      msg: string,
      undo?: {
        id: string;
        expected: string;
        expectedTitle: string;
        title: string;
        nodes: DocNode[];
        footnotes: FootnoteEntry[];
        references: ReferenceEntry[];
        proposalFields?: Record<string, string>;
        expectedProposal?: string;
      },
      restoreDoc?: WritingDoc,
    ) => {
      setToast({ msg, undo, restoreDoc });
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = window.setTimeout(() => setToast(null), undo || restoreDoc ? 7000 : 2800);
    },
    [],
  );

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', settings.theme);
    document.documentElement.setAttribute('data-paper', settings.paperStyle || 'plain');
    document.documentElement.setAttribute('data-font-scale', settings.fontScale);
    document.documentElement.style.setProperty(
      '--editor-font',
      getFontOption(settings.fontFamily).cssFamily,
    );
    try{saveSettings(settings);saveActiveDocId(activeDoc.id);setSettingsError(false)}
    catch{setSettingsError(true)}
    if(activeDoc.id!==activeId)setActiveId(activeDoc.id)
  }, [settings,activeDoc.id,activeId]);

  useEffect(() => {
    if (activeDoc.proposal) return;
    const ids: string[] = [];
    for (const n of activeStructure.nodes) {
      if (n.type === 'image' && n.src.startsWith('hiss-img:')) {
        ids.push(n.src.slice('hiss-img:'.length));
      }
    }
    const missing = ids.filter((id) => !imagesMap[id]);
    if (missing.length === 0) return;
    let alive = true;
    getImagesMap(missing).then((map) => {
      if (alive) setImagesMap((prev) => ({ ...prev, ...map }));
    });
    return () => {
      alive = false;
    };
  }, [activeStructure.nodes, activeDoc.proposal, previewMode, imagesMap]);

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
      const next: FocusScope = prev.focusScope === 'off' ? 'paragraph' : prev.focusScope==='paragraph'?'sentence':'off';
      showToast(next === 'off' ? 'حالت سکون خاموش' : next==='sentence'?'تمرکز روی جمله':'تمرکز روی پاراگراف');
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
        const target=currentDocId.current;
        const saved = await saveImageFile(file);
        if(target!==currentDocId.current)return;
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
      const target=currentDocId.current;
      window.setTimeout(() => {
        if(target!==currentDocId.current)return;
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
      const target=currentDocId.current;
      window.setTimeout(() => {
        if(target!==currentDocId.current)return;
        editorHandleRef.current?.insertReferenceCiteAtSavedCaret(refId);
      }, 25);
      showToast(`منبع [${toPersianDigits(nextRefs.length)}] اضافه و در متن ارجاع داده شد.`);
    },
    [activeDoc.id, activeStructure, showToast],
  );

  const handleCiteExistingRef = useCallback(
    (refId: string) => {
      setPreviewMode(false);
      const target=currentDocId.current;
      window.setTimeout(() => {
        if(target!==currentDocId.current)return;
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

    let hs = 0, tn = 0, ar = 0, qt = 0, el = 0, pt = 0, sp = 0, lw = 0, dg = 0;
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
      lw += res.lineWraps;
      dg += res.digits;
      res.repeatedWords.forEach((w) => repeated.add(w));
      return res.text;
    };

    const nextTitle = run(prevTitle);
    const diffByNodeId: Record<string, Array<[number, number]>> = {};
    const nextNodes: DocNode[] = prevNodes.map((n) => {
      if (n.type === 'paragraph' || n.type === 'heading' || n.type === 'blockquote') {
        const polished = run(n.text);
        if (polished === n.text) return n;
        const ranges = findPolishDiffRanges(n.text, polished);
        if (ranges.length) diffByNodeId[n.id] = ranges;
        return { ...n, text: polished };
      }
      if (n.type === 'image') {
        const nextCaption = run(n.caption);
        return nextCaption === n.caption ? n : { ...n, caption: nextCaption };
      }
      if (n.type === 'table') {
        const nextCaption = run(n.table.caption);
        const nextHeaders = n.table.headers.map(run);
        const nextRows = n.table.rows.map((r) => r.map(run));
        const same =
          nextCaption === n.table.caption &&
          nextHeaders.every((h, idx) => h === n.table.headers[idx]) &&
          nextRows.every((r, rIdx) => r.every((c, cIdx) => c === n.table.rows[rIdx][cIdx]));
        if (same) return n;
        return {
          ...n,
          table: {
            ...n.table,
            caption: nextCaption,
            headers: nextHeaders,
            rows: nextRows,
          },
        };
      }
      return n;
    });
    const nextFootnotes = prevFootnotes.map((f) => {
      const nextText = run(f.text);
      return nextText === f.text ? f : { ...f, text: nextText };
    });
    const nextRefs = prevRefs.map((r) => {
      const nextText = run(r.text);
      return nextText === r.text ? r : { ...r, text: nextText };
    });

    const total = hs + tn + ar + qt + el + pt + sp + lw + dg;
    const unchanged =
      nextTitle === prevTitle &&
      nextNodes.every((n, i) => n === prevNodes[i]) &&
      nextFootnotes.every((f, i) => f === prevFootnotes[i]) &&
      nextRefs.every((r, i) => r === prevRefs[i]);
    if (total === 0 && unchanged) {
      showToast(
        repeated.size > 0
          ? `متن تمیز است. کلمات تکراری: ${Array.from(repeated).slice(0, 3).join('، ')}`
          : 'متن کاملاً تمیز و استاندارد است.',
      );
      return;
    }

    const md = docStructureToMarkdown(nextNodes, nextFootnotes, nextRefs);
    library.checkpoints.current.push(activeDoc);
    if (Object.keys(diffByNodeId).length || nextTitle !== prevTitle) {
      if (Object.keys(diffByNodeId).length) {
        setPolishHighlights({ nonce: Date.now(), byNodeId: diffByNodeId });
      }
      if (nextTitle !== prevTitle) setPolishTitleFlash(true);
      if (polishHighlightTimerRef.current) window.clearTimeout(polishHighlightTimerRef.current);
      polishHighlightTimerRef.current = window.setTimeout(() => {
        setPolishHighlights(null);
        setPolishTitleFlash(false);
      }, 3100);
    }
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
    if (lw) parts.push(`${toPersianDigits(lw)} شکست سطر`);
    if (dg) parts.push(`${toPersianDigits(dg)} عدد`);
    if (repeated.size > 0) parts.push(`تکراری: ${Array.from(repeated).slice(0, 2).join('، ')}`);
    if (!parts.length) parts.push('مرتب‌سازی متن');

    showToast(`اصلاح شد: ${parts.join(' · ')}`, {
      id: activeDoc.id, expected:md,expectedTitle:nextTitle, title: prevTitle,
      nodes: prevNodes,
      footnotes: prevFootnotes,
      references: prevRefs,
    });
  }, [activeDoc, activeStructure, settings.digitStyle, showToast, library.checkpoints]);

  const focusNewDoc=useRef('')
  useEffect(()=>{
    if(activeDoc.id===focusNewDoc.current){
      focusNewDoc.current=''
      editorHandleRef.current?.focusFirstBlock()
    }
  },[activeDoc.id])
  const createDocument = (mode: DocMode | 'proposal') => {
    const fresh = createBlankDoc();
    if (mode === 'proposal') {
      if (!profile.degree) return;
      fresh.proposal = { degree: profile.degree, fields: {} };
      fresh.title = 'پروپوزال ' + degrees[profile.degree];
    } else fresh.docMode = mode;
    setDocs(prev => [fresh, ...prev]);
    setActiveId(fresh.id);
    setPreviewMode(false);
    focusNewDoc.current = fresh.id;
  };
  const handleCreateDoc = () => createDocument(proposal && profile.degree ? 'proposal' : docMode);
  const switchMode = (mode: DocMode | 'proposal') => {
    if (!proposal && mode !== 'proposal') return updateActiveMeta({ docMode: mode });
    const existing = docs.find(d => mode === 'proposal'
      ? d.proposal?.degree === profile.degree
      : !d.proposal && (d.docMode || 'note') === mode);
    setPreviewMode(false);
    if (existing) setActiveId(existing.id);
    else createDocument(mode);
  };
  const proposalButton = profile.degree && (
    <button onClick={() => switchMode('proposal')}
      aria-pressed={proposal?.degree === profile.degree}
      className="rounded-full px-2.5 py-1 cursor-pointer text-[var(--ink-muted)] aria-pressed:bg-[var(--bg-elevated)] aria-pressed:text-[var(--accent)] aria-pressed:font-bold aria-pressed:shadow-sm">
      پروپوزال
    </button>
  );

  const handlePrintPdf=useCallback(async()=>{
    const id=activeDoc.id
    setPreviewMode(true)
    setShareOpen(false)
    await new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())))
    try{
      const media=await getImagesMap(extractImageIdsFromMarkdown(activeDoc.content))
      if(extractImageIdsFromMarkdown(activeDoc.content).some(key=>!media[key]))throw Error()
      setImagesMap(prev=>({...prev,...media}))
      await new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())))
      await document.fonts.ready
      await Promise.all(Array.from(document.images,img=>img.decode()))
      if(document.getElementById('workspace')?.dataset.doc===id)window.print()
    }catch{showToast('تصویر آماده نیست. پیش از چاپ بررسی کنید.')}
  },[activeDoc,showToast])

  const handleStructuralDelete = useCallback(
    (
      label: string,
      nextNodes: DocNode[],
      nextFootnotes: FootnoteEntry[],
      nextRefs: ReferenceEntry[],
    ) => {
      const prevTitle = activeDoc.title;
      const prevNodes = activeStructure.nodes;
      const prevFootnotes = activeStructure.footnotes;
      const prevRefs = activeStructure.references;
      const nextMd = docStructureToMarkdown(nextNodes, nextFootnotes, nextRefs);
      setDocs((prev) =>
        prev.map((d) =>
          d.id === activeDoc.id
            ? {
                ...d,
                nodes: nextNodes,
                footnotes: nextFootnotes,
                references: nextRefs,
                content: nextMd,
                updatedAt: new Date().toISOString(),
              }
            : d,
        ),
      );
      showToast(label, {
        id: activeDoc.id,
        expected: nextMd,
        expectedTitle: prevTitle,
        title: prevTitle,
        nodes: prevNodes,
        footnotes: prevFootnotes,
        references: prevRefs,
      });
    },
    [activeDoc.id, activeDoc.title, activeStructure, setDocs, showToast],
  );

  const handleApplySelectionFont = useCallback(
    (fontId: FontFamilyId | null) => {
      const applied = editorHandleRef.current?.execFont(fontId) ?? false;
      setFontPickerOpen(false);
      if (!applied) {
        showToast('ابتدا بخشی از متن را انتخاب کنید (یا در حالت سکون جمله روی جمله کلیک کنید).');
        return;
      }
      setSelectionFont(fontId);
      showToast(
        fontId ? `فونت بخش انتخاب‌شده به «${getFontOption(fontId).labelFa}» تغییر کرد.` : 'فونت بخش انتخاب‌شده به پیش‌فرض برگشت.',
      );
    },
    [showToast],
  );

  const handleSafeExit = useCallback(async () => {
    if (await library.flush()) {
      if (onExitToLanding) onExitToLanding();
      else navigate('/welcome');
    }
  }, [library, onExitToLanding, navigate]);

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
      if (e.key === 'Escape' && (fontPickerOpen || sectionPickerOpen)) {
        setFontPickerOpen(false);
        setSectionPickerOpen(false);
        return;
      }
      if(e.isComposing || document.querySelector('[role="dialog"]') || library.busy)return
      if (e.key === 'Escape' && previewMode) {
        setPreviewMode(false);
        return;
      }
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.shiftKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        setSpellOpen((v) => !v);
        return;
      }
      if(proposal && !(mod && e.shiftKey && e.key.toLowerCase()==='e')) return;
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
  }, [proposal, previewMode, cycleFocusScope, handlePolish, showToast,library.busy,fontPickerOpen,sectionPickerOpen]);

  const wordCount = useMemo(() => {
    if (proposal) return countWords(activeDoc.content || '');
    let total = 0;
    for (const n of activeStructure.nodes) total += countSingleNodeWords(n);
    for (const f of activeStructure.footnotes) total += countEntryWords(f);
    for (const r of activeStructure.references) total += countEntryWords(r);
    return total;
  }, [proposal, activeDoc.content, activeStructure]);
  const charCount = (activeDoc.content || '').length;
  const readingMins = estimateReadingMinutes(wordCount);
  const [quickIssues,setQuickIssues]=useState(0)
  useEffect(()=>{
    if (proposal) return;
    const timer=window.setTimeout(()=>{
      setQuickIssues(detectQuickIssues(activeDoc.title+'\n'+activeDoc.content))
    },650)
    return ()=>window.clearTimeout(timer)
  },[activeDoc.title,activeDoc.content,proposal])
  const goalPct = Math.min(100, Math.round((wordCount / Math.max(1, activeDoc.wordGoal || 500)) * 100));
  const nextFnNumber = useMemo(
    () => getOrderedFootnotes(activeStructure.nodes, activeStructure.footnotes).ordered.length + 1,
    [activeStructure.nodes, activeStructure.footnotes],
  );

  const renderedHtml = useMemo(
    () => previewMode ? renderMarkdownToHtml(activeDoc.content || '', imagesMap, { numberedSections: docMode === 'article' }) : '',
    [activeDoc.content, imagesMap, previewMode, docMode],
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
    <div id="workspace" data-doc={activeDoc.id} inert={library.busy} className="paper-grain relative min-h-screen flex flex-col bg-[var(--bg)] text-[var(--ink)] transition-colors duration-300">
      {library.busy && <div className="fixed inset-0 z-[100] bg-black/20 grid place-items-center"><span className="p-4 rounded-xl bg-[var(--bg)]">لطفاً صبر کنید…</span></div>}
      {(library.error||library.notice||settingsError)&&<div role="alert" className="no-print sticky top-0 z-[99] p-3 bg-[var(--ink)] text-[var(--bg)] text-sm flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span>{library.error || library.notice || 'ذخیره تنظیمات یا شناسه سند فعال انجام نشد.'}</span>
        {library.error && <><button className="underline cursor-pointer" onClick={()=>void library.flush(true)}>تلاش مجدد</button>
        <button className="underline cursor-pointer" onClick={()=>void library.backup()}>نسخه اضطراری</button></>}
        {library.notice && savedAt === 'conflict' && (
          <button className="underline cursor-pointer" onClick={()=>setDrawerOpen(true)}>بررسی نسخه‌ها</button>
        )}
        {library.notice && <button className="underline cursor-pointer" onClick={()=>library.setNotice('')}>بستن</button>}
      </div>}
      {/* Hairline Writing-Goal Progress Bar */}
      <div className="no-print fixed top-0 inset-x-0 h-[2px] z-40 bg-transparent pointer-events-none">
        <div
          className="h-full transition-all duration-500 ease-out"
          style={{ width: `${goalPct}%`, backgroundColor: 'var(--accent)', opacity: wordCount > 0 ? 0.68 : 0 }}
        />
      </div>

      {/* Whisper Top Bar — ALWAYS clean & zero-overflow across 390px / 768px / 862px / Desktop! */}
      <header
        className={`no-print sticky top-0 z-30 h-14 px-2 sm:px-6 flex items-center justify-between gap-1 sm:gap-2 transition-opacity duration-500 ${
          isChromeDimmed ? 'opacity-20 hover:opacity-100' : 'opacity-100'
        }`}
        style={{
          backgroundColor: 'color-mix(in srgb, var(--bg) 96%, transparent)',
        }}
      >
        <div className="flex items-center gap-1 sm:gap-2.5 shrink-0 min-w-0">
          <button
            onClick={() => setDrawerOpen(true)}
            title="نوشته‌های من (Ctrl+Shift+E)"
            className="p-1.5 sm:p-2 rounded-xl text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer shrink-0"
          >
            <PanelRight className="w-[17px] h-[17px] sm:w-[18px] sm:h-[18px]" />
          </button>
          <BrandLogo size="sm" />

          {/* Mode Toggle: نوشتن متن / نوشتن مقاله */}
          <div className="hidden md:flex items-center rounded-full bg-[var(--surface-subtle)] p-0.5 mr-1 text-[11px]">
            <button
              onClick={() => switchMode('note')}
              className={`rounded-full px-2.5 py-1 font-medium transition-all cursor-pointer ${
                !proposal && docMode === 'note'
                  ? 'bg-[var(--bg-elevated)] text-[var(--ink)] shadow-sm font-bold'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
              }`}
            >
              نوشتن متن
            </button>
            <button
              onClick={() => {
                switchMode('article');
                showToast('حالت مقاله فعال شد — بخش منابع و ارجاع Drag & Drop باز است.');
              }}
              className={`rounded-full px-2.5 py-1 font-medium transition-all cursor-pointer ${
                !proposal && docMode === 'article'
                  ? 'bg-[var(--bg-elevated)] text-[var(--accent)] shadow-sm font-bold'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
              }`}
            >
              نوشتن مقاله
            </button>
            {proposalButton}
          </div>

          <button
            onClick={handleCreateDoc}
            title="نوشته جدید" aria-label="نوشته جدید"
            className="hidden lg:inline-flex p-1.5 rounded-lg text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>

        {/* Always-visible compact utility cluster: Spellcheck, Polish, Preview, Export, Fullscreen(lg), Settings, Account */}
        <div className="flex items-center gap-0 sm:gap-1 shrink-0">
          <button
            onClick={() => setSpellOpen(true)}
            title="غلط‌یاب هوشمند محلی (Ctrl+Shift+S)"
            aria-label="غلط‌یاب هوشمند محلی"
            className={`relative inline-flex items-center gap-1 rounded-xl p-1.5 sm:px-2 sm:py-1.5 text-[11px] font-medium transition-colors cursor-pointer ${
              settings.spellcheck
                ? 'bg-[var(--accent-soft)] text-[var(--ink)]'
                : 'text-[var(--ink)] hover:bg-[var(--surface-hover)]'
            }`}
          >
            <SpellCheck2 className="w-[16px] h-[16px] text-[var(--accent)]" />
            <span className="hidden lg:inline">غلط‌یاب</span>
            {settings.spellcheck && spell.issues.length > 0 && (
              <span className="persian-nums absolute -top-0.5 -left-0.5 lg:static rounded-full bg-[#c0392b] text-white text-[9px] leading-none px-1 py-0.5 lg:px-1.5 font-bold">
                {toPersianDigits(spell.issues.length)}
              </span>
            )}
          </button>

          {!proposal && <>
          <button
            onClick={handlePolish}
            title="اصلاح هوشمند فارسی (Ctrl+Shift+P)"
            className="relative inline-flex items-center gap-1 rounded-xl p-1.5 sm:px-2 sm:py-1.5 text-[11px] font-medium text-[var(--ink)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
          >
            <Sparkles className="w-[16px] h-[16px] text-[var(--accent)]" />
            <span className="hidden lg:inline">اصلاح</span>
            {quickIssues > 0 && (
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] absolute top-1 right-1" />
            )}
          </button>

          <button
            onClick={() => setPreviewMode((v) => !v)}
            title={previewMode ? 'بازگشت به ویرایش (Ctrl+Enter)' : 'پیش‌نمایش خواندن و چاپ (Ctrl+Enter)'}
            className={`p-1.5 sm:p-2 rounded-xl transition-all cursor-pointer ${
              previewMode
                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-hover)]'
            }`}
          >
            {previewMode ? <PenLine className="w-[16px] h-[16px]" /> : <Eye className="w-[16px] h-[16px]" />}
          </button>

          <button
            onClick={() => setShareOpen(true)}
            title="خروجی Word و PDF"
            className="p-1.5 sm:p-2 rounded-xl text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
          >
            <Share2 className="w-[16px] h-[16px]" />
          </button>

          </>}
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
            className="p-1.5 sm:p-2 rounded-xl text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
          >
            <SlidersHorizontal className="w-[16px] h-[16px]" />
          </button>

          <button
            onClick={() => setAccountOpen(true)}
            title={`حساب محلی: ${profile.name}`}
            aria-label={`حساب محلی: ${profile.name}`}
            className="inline-flex items-center gap-1 rounded-full bg-[var(--surface-subtle)] hover:bg-[var(--surface-hover)] p-1.5 sm:px-2.5 sm:py-1.5 text-[11px] font-bold text-[var(--ink)] transition-colors cursor-pointer shrink-0 sm:mr-0.5"
          >
            <User className="w-3.5 h-3.5 text-[var(--accent)]" />
            <span className="hidden md:inline max-w-[78px] truncate">{profile.name}</span>
          </button>

          <button
            onClick={() => void handleSafeExit()}
            title="خروج به صفحه اصلی (نوشته‌ها ذخیره می‌مانند)"
            aria-label="خروج به صفحه اصلی"
            className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)] p-1.5 sm:px-2.5 sm:py-1.5 text-[11px] font-medium text-[var(--ink-muted)] hover:text-[var(--ink)] transition-colors cursor-pointer shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">خروج</span>
          </button>
        </div>
      </header>

      {/* Mobile & Compact Tablet Mode Switch Pill */}
      <div className="no-print md:hidden flex justify-center pt-2 px-4">
        <div className="inline-flex items-center rounded-full bg-[var(--surface-subtle)] p-0.5 text-[11px]">
          <button
            onClick={() => switchMode('note')}
            className={`rounded-full px-3 py-1 font-medium cursor-pointer ${
              !proposal && docMode === 'note' ? 'bg-[var(--bg-elevated)] text-[var(--ink)] font-bold shadow-sm' : 'text-[var(--ink-muted)]'
            }`}
          >
            نوشتن متن
          </button>
          <button
            onClick={() => switchMode('article')}
            className={`rounded-full px-3 py-1 font-medium cursor-pointer ${
              !proposal && docMode === 'article' ? 'bg-[var(--bg-elevated)] text-[var(--accent)] font-bold shadow-sm' : 'text-[var(--ink-muted)]'
            }`}
          >
            نوشتن مقاله
          </button>
          {proposalButton}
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
            {toast.undo &&
              toast.undo.id === activeDoc.id &&
              (toast.undo.proposalFields
                ? toast.undo.expectedProposal === JSON.stringify(activeDoc.proposal?.fields ?? {})
                : toast.undo.expected === activeDoc.content && toast.undo.expectedTitle === activeDoc.title) && (
              <button
                onClick={() => {
                  const u = toast.undo!;
                  if (u.proposalFields) {
                    setDocs((prev) =>
                      prev.map((d) =>
                        d.id === u.id &&
                        d.proposal &&
                        JSON.stringify(d.proposal.fields) === u.expectedProposal
                          ? { ...d, ...buildProposalPatch(d.proposal, u.proposalFields!), updatedAt: new Date().toISOString() }
                          : d,
                      ),
                    );
                  } else {
                    const md = docStructureToMarkdown(u.nodes, u.footnotes, u.references);
                    setDocs((prev) =>
                      prev.map((d) =>
                        d.id === u.id && d.content === u.expected && d.title === u.expectedTitle
                          ? { ...d, title: u.title, nodes: u.nodes, footnotes: u.footnotes, references: u.references, content: md }
                          : d,
                      ),
                    );
                  }
                  setPolishHighlights(null);
                  setToast(null);
                }}
                className="shrink-0 inline-flex items-center gap-1 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] px-2.5 py-0.5 font-bold cursor-pointer hover:opacity-80"
              >
                <Undo2 className="w-3 h-3" />
                برگرداندن
              </button>
            )}
            {toast.restoreDoc && (
              <button
                onClick={() => {
                  const savedDoc = toast.restoreDoc!;
                  setDocs((prev) => (prev.some((d) => d.id === savedDoc.id) ? prev : [savedDoc, ...prev]));
                  setActiveId(savedDoc.id);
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
      {proposal ? <ProposalEditor key={'proposal-'+activeDoc.id} proposal={proposal}
        onCreate={handleCreateDoc}
        onChange={fields => updateActiveMeta(buildProposalPatch(proposal, fields))} /> : <main className="relative z-10 flex-1 w-full px-5 sm:px-8 pt-8 sm:pt-14 pb-24">
        <div
          dir="rtl"
          className={`print-sheet hiss-paper-sheet mx-auto text-right transition-all duration-300 ${MEASURE_CLASS[settings.measureWidth]}`}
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
                  transition: 'opacity 0.28s ease, background-color 0.5s ease',
                  backgroundColor: polishTitleFlash ? 'rgba(245, 184, 65, 0.35)' : 'transparent',
                }}
                aria-label="عنوان نوشته" id="hiss-doc-title" placeholder="عنوان..."
                className="font-editor w-full rounded-xl bg-transparent outline-none text-right text-2xl sm:text-[32px] font-bold leading-snug text-[var(--ink)] placeholder:text-[var(--ink-faint)] mb-6"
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
                polishHighlights={polishHighlights}
                spellIssues={settings.spellcheck ? spell.issues : undefined}
                onChange={(n, f, r) => {
                  if (polishHighlights) setPolishHighlights(null);
                  updateStructure(n, f, r);
                }}
                onStructuralDelete={handleStructuralDelete}
                onRequestAddReference={openReferenceModal}
                onPasteImage={handlePasteImage}
                onPasteLatexTable={handlePasteLatexTable}
                onTypingActivity={handleTypingActivity}
              />
            </>
          )}
        </div>
      </main>}

      {/* Unified Docked Writing & Insert Strip (No clipping at 390px, 768px, 862px, or Desktop!) */}
      {!proposal && !previewMode && (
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
                !proposal && docMode === 'article'
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-bold'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-hover)]'
              }`}
            >
              <Quote className="w-[15px] h-[15px] sm:w-3.5 sm:h-3.5" />
              <span className="hidden sm:inline">منبع</span>
            </button>

            {!proposal && docMode === 'article' && (
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  editorHandleRef.current?.captureSelection();
                }}
                onClick={() => {
                  setFontPickerOpen(false);
                  setSectionPickerOpen((v) => !v);
                }}
                title="افزودن یا تغییر سطح بخش مقاله (۱ / ۱.۱ / ۱.۱.۱)"
                aria-label="بخش‌های مقاله"
                aria-expanded={sectionPickerOpen}
                className={`inline-flex items-center gap-1 rounded-full p-1.5 sm:px-2 sm:py-1 text-[11px] font-medium transition-colors cursor-pointer shrink-0 ${
                  sectionPickerOpen
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-bold'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-hover)]'
                }`}
              >
                <ListTree className="w-[15px] h-[15px] sm:w-3.5 sm:h-3.5" />
                <span className="hidden sm:inline">بخش</span>
              </button>
            )}

            <span className="w-px h-3.5 sm:h-4 bg-[var(--border)] mx-0.5 sm:mx-1 shrink-0" />

            {/* Formatting Group: Bold, Italic, Selection Font, Lists, Indent */}
            {[
              { cmd: 'bold' as const, icon: Bold, title: 'ضخیم (Ctrl+B)' },
              { cmd: 'italic' as const, icon: Italic, title: 'مورب (Ctrl+I)' },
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
                aria-label={b.title}
                className="p-1.5 rounded-full text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer shrink-0"
              >
                <b.icon className="w-[14px] h-[14px] sm:w-3.5 sm:h-3.5" />
              </button>
            ))}

            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                editorHandleRef.current?.captureSelection();
                setSelectionFont(editorHandleRef.current?.getSelectionFont() ?? null);
              }}
              onClick={() => setFontPickerOpen((v) => !v)}
              title="تغییر فونت متن انتخاب‌شده"
              aria-label="تغییر فونت متن انتخاب‌شده"
              aria-expanded={fontPickerOpen}
              className={`p-1.5 rounded-full transition-colors cursor-pointer shrink-0 ${
                fontPickerOpen || selectionFont
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-hover)]'
              }`}
            >
              <Type className="w-[14px] h-[14px] sm:w-3.5 sm:h-3.5" />
            </button>

            {[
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
                aria-label={b.title}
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
                {settings.focusScope==='sentence'?'سکون جمله':settings.focusScope==='paragraph'?'سکون بند':'سکون'}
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

      {/* Compact Upward Selection-Font Picker Popover */}
      <AnimatePresence>
        {!proposal && !previewMode && fontPickerOpen && (
          <>
            <div
              onClick={() => setFontPickerOpen(false)}
              className="no-print fixed inset-0 z-30"
            />
            <motion.div
              initial={{ opacity: 0, y: 8, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 6, scale: 0.96 }}
              transition={{ duration: 0.14 }}
              role="menu"
              aria-label="انتخاب فونت متن انتخاب‌شده"
              className="no-print fixed bottom-[92px] left-1/2 -translate-x-1/2 z-40 w-[290px] max-w-[92vw] max-h-[55vh] overflow-y-auto rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-3 shadow-2xl"
            >
              <div className="flex items-center justify-between mb-2 px-1">
                <span className="text-[11px] font-bold text-[var(--ink)]">
                  {settings.focusScope === 'sentence' ? 'فونت بخش انتخاب‌شده / جمله فعال' : 'فونت بخش انتخاب‌شده'}
                </span>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handleApplySelectionFont(null)}
                  className="text-[10.5px] text-[var(--accent)] hover:underline cursor-pointer"
                >
                  فونت پیش‌فرض
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {PERSIAN_FONTS.map((f) => {
                  const isActive = selectionFont === f.id;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      role="menuitem"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => handleApplySelectionFont(f.id)}
                      className={`rounded-xl px-2.5 py-2 text-right border transition-all cursor-pointer ${
                        isActive
                          ? 'bg-[var(--accent-soft)] border-[var(--accent)]/60 text-[var(--ink)]'
                          : 'bg-[var(--bg)] border-[var(--border)] text-[var(--ink)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <div
                        className="text-xs font-semibold leading-tight truncate"
                        style={{ fontFamily: f.cssFamily }}
                      >
                        {f.labelFa}
                      </div>
                      <div className="text-[9.5px] text-[var(--ink-muted)] mt-0.5">{f.subtitleFa}</div>
                    </button>
                  );
                })}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Upward Article Section Picker (strictly Article Mode!) */}
      <AnimatePresence>
        {!proposal && !previewMode && docMode === 'article' && sectionPickerOpen && (
          <>
            <div
              onClick={() => setSectionPickerOpen(false)}
              className="no-print fixed inset-0 z-30"
            />
            <motion.div
              initial={{ opacity: 0, y: 8, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 6, scale: 0.96 }}
              transition={{ duration: 0.14 }}
              role="menu"
              aria-label="انتخاب سطح بخش مقاله"
              className="no-print fixed bottom-[92px] left-1/2 -translate-x-1/2 z-40 w-[260px] max-w-[92vw] rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-2.5 shadow-2xl space-y-1"
            >
              <div className="px-2 py-1 text-[11px] font-bold text-[var(--ink)]">
                ساختار بخش‌های مقاله
              </div>
              {[
                { level: 1 as const, badge: '۱', title: 'بخش اصلی', hint: 'مثلاً: ۱ مقدمه' },
                { level: 2 as const, badge: '۱.۱', title: 'زیربخش', hint: 'مثلاً: ۱.۱ بیان مسئله' },
                { level: 3 as const, badge: '۱.۱.۱', title: 'زیربخش فرعی', hint: 'مثلاً: ۱.۱.۱ اهداف جزئی' },
              ].map((s) => (
                <button
                  key={s.level}
                  type="button"
                  role="menuitem"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    editorHandleRef.current?.insertOrConvertSection(s.level);
                    setSectionPickerOpen(false);
                    showToast(`بخش سطح ${toPersianDigits(s.level)} (${s.title}) تنظیم شد.`);
                  }}
                  className="w-full flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-right hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
                >
                  <div>
                    <div className="text-xs font-bold text-[var(--ink)]">{s.title}</div>
                    <div className="text-[10px] text-[var(--ink-muted)]">{s.hint}</div>
                  </div>
                  <span
                    dir="ltr"
                    className="rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] px-2 py-0.5 text-[11px] font-bold shrink-0"
                  >
                    {s.badge}
                  </span>
                </button>
              ))}
              <button
                type="button"
                role="menuitem"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  editorHandleRef.current?.insertOrConvertSection('paragraph');
                  setSectionPickerOpen(false);
                }}
                className="w-full rounded-xl px-2.5 py-1.5 text-[11px] text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-hover)] border-t border-[var(--border)] mt-1 cursor-pointer"
              >
                بازگشت به متن عادی
              </button>
            </motion.div>
          </>
        )}
      </AnimatePresence>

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
          {!proposal && quickIssues > 0 && !previewMode && (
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
          <span role="status" className={savedAt === 'error' ? 'text-[#b84032] font-bold' : savedAt === 'conflict' ? 'text-[#B97B12] font-bold' : 'opacity-80'}>
            {savedAt === 'dirty'
              ? 'در انتظار مکث…'
              : savedAt === 'saving'
              ? 'در حال ذخیره…'
              : savedAt === 'error'
              ? 'خطا در ذخیره!'
              : savedAt === 'conflict'
              ? 'تعارض هم‌زمان'
              : 'ذخیره شد ✓'}
          </span>
        </div>
      </footer>

      {/* Drawers & Modals */}
      <DocumentsDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        docs={visibleDocs}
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
          if (orig.proposal) copy.proposal = structuredClone(orig.proposal);
          copy.content = orig.content;
          copy.nodes = orig.nodes ? JSON.parse(JSON.stringify(orig.nodes)) : undefined;
          copy.footnotes = orig.footnotes ? JSON.parse(JSON.stringify(orig.footnotes)) : undefined;
          copy.references = orig.references ? JSON.parse(JSON.stringify(orig.references)) : undefined;
          copy.ignoredWords = orig.ignoredWords ? [...orig.ignoredWords] : undefined;
          setDocs((prev) => [copy, ...prev]);
          setActiveId(copy.id);
          showToast('کپی ساخته شد.');
        }}
        onDelete={(id) => {
          const removed = docs.find((d) => d.id === id);
          setDocs((prev) => {
            const next = prev.filter((d) => d.id !== id);
            if (id === activeId && next.length > 0) setActiveId(next[0].id);
            return next;
          });
          if (removed) {
            showToast(`«${removed.title.trim() || 'بدون عنوان'}» حذف شد.`, undefined, removed);
          }
        }}
        onHistory={library.history}
        onExportBackup={library.backup}
        onImportBackup={library.restore}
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

      <ShareExportModal key={activeDoc.id}
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        doc={activeDoc}
        fontFamily={settings.fontFamily}
        onPrintPdf={handlePrintPdf}
        onNotify={(msg) => showToast(msg)}
      />

      <SpellcheckPanel
        open={spellOpen}
        onClose={() => setSpellOpen(false)}
        enabled={Boolean(settings.spellcheck)}
        informalMode={Boolean(settings.spellcheckInformal)}
        modeLabel={proposal ? 'پروپوزال دانشگاه اصفهان' : docMode === 'article' ? 'نوشتن مقاله' : 'نوشتن متن'}
        onToggleEnabled={(next) => updateSettings({ spellcheck: next })}
        onToggleInformal={(next) => updateSettings({ spellcheckInformal: next })}
        issues={spell.issues}
        loading={spell.loading}
        error={spell.error}
        ignoredWords={ignoredWords}
        onApplyFix={(issue: SpellIssue, replacement: string) => {
          if (proposal) {
            const prevFields = proposal.fields;
            const prevVal = prevFields[issue.blockId] || '';
            const nextVal = applySpellFix(prevVal, issue, replacement);
            if (nextVal === prevVal) return;
            const nextFields = { ...prevFields, [issue.blockId]: nextVal };
            library.checkpoints.current.push(activeDoc);
            setDocs((prev) =>
              prev.map((d) =>
                d.id === activeDoc.id && d.proposal
                  ? { ...d, ...buildProposalPatch(d.proposal, nextFields), updatedAt: new Date().toISOString() }
                  : d,
              ),
            );
            showToast(`«${issue.word}» ← «${replacement}»`, {
              id: activeDoc.id,
              expected: activeDoc.content,
              expectedTitle: activeDoc.title,
              title: activeDoc.title,
              nodes: activeStructure.nodes,
              footnotes: activeStructure.footnotes,
              references: activeStructure.references,
              proposalFields: prevFields,
              expectedProposal: JSON.stringify(nextFields),
            });
            return;
          }
          const prevNodes = activeStructure.nodes;
          const prevFootnotes = activeStructure.footnotes;
          const prevRefs = activeStructure.references;
          const prevTitle = activeDoc.title;
          const prevContent = activeDoc.content;
          if (issue.blockId === '__title__') {
            const nextTitle = applySpellFix(prevTitle, issue, replacement);
            if (nextTitle === prevTitle) return;
            library.checkpoints.current.push(activeDoc);
            updateActiveMeta({ title: nextTitle });
            showToast(`«${issue.word}» ← «${replacement}»`, {
              id: activeDoc.id,
              expected: prevContent,
              expectedTitle: nextTitle,
              title: prevTitle,
              nodes: prevNodes,
              footnotes: prevFootnotes,
              references: prevRefs,
            });
            return;
          }
          const nextNodes = prevNodes.map((n) => {
            if (n.id !== issue.blockId) return n;
            if (n.type !== 'paragraph' && n.type !== 'heading' && n.type !== 'blockquote') return n;
            return { ...n, text: applySpellFix(n.text, issue, replacement) };
          });
          const nextContent = docStructureToMarkdown(nextNodes, prevFootnotes, prevRefs);
          if (nextContent === prevContent) return;
          library.checkpoints.current.push(activeDoc);
          updateStructure(nextNodes, prevFootnotes, prevRefs);
          showToast(`«${issue.word}» ← «${replacement}»`, {
            id: activeDoc.id,
            expected: nextContent,
            expectedTitle: prevTitle,
            title: prevTitle,
            nodes: prevNodes,
            footnotes: prevFootnotes,
            references: prevRefs,
          });
        }}
        onApplyAllSafe={() => {
          const byBlock = new Map<string, SpellIssue[]>();
          for (const it of spell.issues) {
            const arr = byBlock.get(it.blockId) || [];
            arr.push(it);
            byBlock.set(it.blockId, arr);
          }
          if (proposal) {
            const prevFields = proposal.fields;
            const nextFields = { ...prevFields };
            let total = 0;
            for (const [key, list] of byBlock.entries()) {
              const res = applyBatchSpellFixes(nextFields[key] || '', list);
              if (res.applied > 0) {
                nextFields[key] = res.text;
                total += res.applied;
              }
            }
            if (total === 0) return;
            library.checkpoints.current.push(activeDoc);
            setDocs((prev) =>
              prev.map((d) =>
                d.id === activeDoc.id && d.proposal
                  ? { ...d, ...buildProposalPatch(d.proposal, nextFields), updatedAt: new Date().toISOString() }
                  : d,
              ),
            );
            showToast(`${toPersianDigits(total)} مورد اصلاح شد.`, {
              id: activeDoc.id,
              expected: activeDoc.content,
              expectedTitle: activeDoc.title,
              title: activeDoc.title,
              nodes: activeStructure.nodes,
              footnotes: activeStructure.footnotes,
              references: activeStructure.references,
              proposalFields: prevFields,
              expectedProposal: JSON.stringify(nextFields),
            });
            return;
          }
          const prevNodes = activeStructure.nodes;
          const prevFootnotes = activeStructure.footnotes;
          const prevRefs = activeStructure.references;
          const prevTitle = activeDoc.title;
          let nextTitle = prevTitle;
          let total = 0;
          const titleList = byBlock.get('__title__');
          if (titleList) {
            const res = applyBatchSpellFixes(prevTitle, titleList);
            nextTitle = res.text;
            total += res.applied;
          }
          const nextNodes = prevNodes.map((n) => {
            if (n.type !== 'paragraph' && n.type !== 'heading' && n.type !== 'blockquote') return n;
            const list = byBlock.get(n.id);
            if (!list) return n;
            const res = applyBatchSpellFixes(n.text, list);
            total += res.applied;
            return res.applied > 0 ? { ...n, text: res.text } : n;
          });
          if (total === 0) return;
          const nextContent = docStructureToMarkdown(nextNodes, prevFootnotes, prevRefs);
          library.checkpoints.current.push(activeDoc);
          setDocs((prev) =>
            prev.map((d) =>
              d.id === activeDoc.id
                ? { ...d, title: nextTitle, nodes: nextNodes, footnotes: prevFootnotes, references: prevRefs, content: nextContent, updatedAt: new Date().toISOString() }
                : d,
            ),
          );
          showToast(`${toPersianDigits(total)} مورد اصلاح شد.`, {
            id: activeDoc.id,
            expected: nextContent,
            expectedTitle: nextTitle,
            title: prevTitle,
            nodes: prevNodes,
            footnotes: prevFootnotes,
            references: prevRefs,
          });
        }}
        onJumpToIssue={(issue: SpellIssue) => {
          setSpellOpen(false);
          window.setTimeout(() => {
            if (proposal) {
              const target =
                (document.getElementById(issue.blockId) as HTMLElement | null) ||
                (document.querySelector(`main.proposal [name="${issue.blockId}"]`) as HTMLElement | null);
              if (target) {
                const details = target.closest('details');
                if (details) details.open = true;
                target.scrollIntoView({ behavior: 'smooth', block: 'center' });
                target.focus({ preventScroll: true });
                if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
                  try {
                    if (target.value.slice(issue.start, issue.end) === issue.word) {
                      target.setSelectionRange(issue.start, issue.end);
                    }
                  } catch {
                    /* ignore non-text input */
                  }
                }
              }
            } else if (issue.blockId === '__title__') {
              const el = document.getElementById('hiss-doc-title') as HTMLInputElement | null;
              if (el) {
                el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                el.focus({ preventScroll: true });
                try {
                  if (el.value.slice(issue.start, issue.end) === issue.word) {
                    el.setSelectionRange(issue.start, issue.end);
                  }
                } catch {
                  /* ignore */
                }
              }
            } else {
              editorHandleRef.current?.focusNodeById(issue.blockId);
            }
          }, 120);
        }}
        onIgnoreWord={(word: string) => {
          const norm = barePersian(word.trim());
          if (!norm || ignoredWords.includes(norm)) return;
          if (norm.length > MAX_IGNORED_WORD_LENGTH) {
            showToast(`حداکثر طول واژه برای نادیده گرفتن ${toPersianDigits(MAX_IGNORED_WORD_LENGTH)} نویسه است.`);
            return;
          }
          if (ignoredWords.length >= MAX_IGNORED_WORDS) {
            showToast('فهرست نادیده‌گرفته‌ها پر است. ابتدا یک واژه را از فهرست حذف کنید.');
            return;
          }
          updateActiveMeta({ ignoredWords: [...ignoredWords, norm] });
          showToast(`«${word}» برای این سند نادیده گرفته شد.`);
        }}
        onRemoveIgnoredWord={(word: string) => {
          updateActiveMeta({ ignoredWords: ignoredWords.filter((w) => w !== word) });
        }}
        onClearIgnored={() => {
          updateActiveMeta({ ignoredWords: [] });
          showToast('لیست واژه‌های نادیده‌گرفته‌شده پاک شد.');
        }}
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
        totalWords={accountOpen ? docs.reduce((sum, d) => sum + countWords(d.content || ''), 0):0}
        onRename={(newName, degree) => {
          onRenameProfile(newName, degree);
          showToast(`تنظیمات حساب محلی ذخیره شد.`);
        }}
        onExportBackup={library.backup}
        onDeleteAllNotes={()=>void library.clear(false)}
        onResetAccount={()=>void library.clear(true)}
        onOpenLanding={handleSafeExit}
      />
    </div>
  );
};
