import {
  createSpellEngine,
  MAX_IGNORED_WORDS,
  type GhalatyabRules,
  type SpellDict,
  type SpellEngine,
  type SpellIssue,
} from '../lib/spellcheck';

interface CheckRequest {
  type: 'check';
  reqId: number;
  blocks: Array<{ id: string; text: string; label?: string }>;
  informalMode: boolean;
  ignoredWords: string[];
}

interface WorkerReply {
  type: 'result' | 'error';
  reqId: number;
  issues?: SpellIssue[];
  message?: string;
}

let enginePromise: Promise<SpellEngine> | null = null;

function loadEngine(): Promise<SpellEngine> {
  if (!enginePromise) {
    enginePromise = Promise.all([
      fetch('/spell/rules.json').then((r) => {
        if (!r.ok) throw new Error('rules_fetch_failed');
        return r.json() as Promise<GhalatyabRules>;
      }),
      fetch('/spell/dict.json').then((r) => {
        if (!r.ok) throw new Error('dict_fetch_failed');
        return r.json() as Promise<SpellDict>;
      }),
    ])
      .then(([rules, dict]) => createSpellEngine(rules, dict))
      .catch((err) => {
        enginePromise = null;
        throw err;
      });
  }
  return enginePromise;
}

self.onmessage = async (event: MessageEvent<CheckRequest>) => {
  const msg = event.data;
  if (
    !msg ||
    typeof msg !== 'object' ||
    msg.type !== 'check' ||
    typeof msg.reqId !== 'number' ||
    !Array.isArray(msg.blocks)
  ) {
    return;
  }
  const safeBlocks = msg.blocks.slice(0, 2000);
  const safeIgnored = Array.isArray(msg.ignoredWords)
    ? msg.ignoredWords.filter((w): w is string => typeof w === 'string').slice(0, MAX_IGNORED_WORDS)
    : [];
  const informalMode = Boolean(msg.informalMode);
  try {
    const engine = await loadEngine();
    const issues: SpellIssue[] = [];
    for (const block of safeBlocks) {
      if (issues.length >= 200) break;
      if (!block || typeof block.id !== 'string' || typeof block.text !== 'string') continue;
      const found = engine.checkBlock(block.id, block.text, {
        blockLabel: typeof block.label === 'string' ? block.label : undefined,
        informalMode,
        ignoredWords: safeIgnored,
        maxIssuesPerBlock: 60,
      });
      for (const it of found) {
        if (issues.length >= 200) break;
        issues.push(it);
      }
    }
    const reply: WorkerReply = { type: 'result', reqId: msg.reqId, issues };
    self.postMessage(reply);
  } catch {
    const reply: WorkerReply = {
      type: 'error',
      reqId: msg.reqId,
      message: 'بارگذاری فایل‌های غلط‌یاب محلی انجام نشد.',
    };
    self.postMessage(reply);
  }
};
