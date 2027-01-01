import { useEffect, useRef, useState } from 'react';
import type { SpellIssue } from './spellcheck';

export interface SpellBlockInput {
  id: string;
  text: string;
  label?: string;
}

interface UseSpellcheckResult {
  issues: SpellIssue[];
  loading: boolean;
  error: string;
}

export function useSpellcheck(
  enabled: boolean,
  blocks: SpellBlockInput[],
  informalMode: boolean,
  ignoredWords: string[],
): UseSpellcheckResult {
  const [issues, setIssues] = useState<SpellIssue[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const workerRef = useRef<Worker | null>(null);
  const reqIdRef = useRef(0);

  // Terminate worker when spellcheck is disabled or component unmounts
  useEffect(() => {
    if (!enabled) {
      if (workerRef.current) {
        workerRef.current.terminate();
        workerRef.current = null;
      }
      setIssues([]);
      setLoading(false);
      setError('');
    }
    return () => {
      if (workerRef.current) {
        workerRef.current.terminate();
        workerRef.current = null;
      }
    };
  }, [enabled]);

  useEffect(() => {
    // Invalidate the previous result before the debounce, including on document switches.
    const reqId = ++reqIdRef.current;
    if (!enabled) return;
    setIssues([]);
    setError('');
    setLoading(true);

    const timer = window.setTimeout(() => {
      if (!workerRef.current) {
        try {
          const worker = new Worker(new URL('../workers/spellWorker.ts', import.meta.url), {
            type: 'module',
          });
          worker.onmessage = (
            event: MessageEvent<{ type: 'result' | 'error'; reqId: number; issues?: SpellIssue[]; message?: string }>,
          ) => {
            const msg = event.data;
            if (!msg || typeof msg !== 'object' || msg.reqId !== reqIdRef.current) return;
            setLoading(false);
            if (msg.type === 'result' && Array.isArray(msg.issues)) {
              setIssues(msg.issues);
              setError('');
            } else {
              setError(typeof msg.message === 'string' ? msg.message : 'خطا در غلط‌یاب محلی.');
            }
          };
          worker.onerror = () => {
            if (workerRef.current !== worker) return;
            worker.terminate();
            workerRef.current = null;
            setLoading(false);
            setError('اجرای پردازشگر غلط‌یاب ممکن نشد.');
          };
          workerRef.current = worker;
        } catch {
          setLoading(false);
          setError('مرورگر از غلط‌یاب پس‌زمینه پشتیبانی نمی‌کند.');
          return;
        }
      }

      workerRef.current.postMessage({
        type: 'check',
        reqId,
        blocks,
        informalMode,
        ignoredWords,
      });
    }, 320);

    return () => window.clearTimeout(timer);
  }, [enabled, blocks, informalMode, ignoredWords]);

  return { issues, loading, error };
}
