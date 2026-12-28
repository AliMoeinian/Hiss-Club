import React from 'react';
import { version } from '../../package.json';
import { DOCS_KEY, downloadTextFile, saveActiveDocId } from '../lib/storage';
import { openDB } from '../lib/imageStore';

async function rescue() {
  const pending: Record<string, string | null> = {};
  try {
    const raw = localStorage.getItem(DOCS_KEY);
    if (raw !== null) downloadTextFile('original.json', raw, 'application/json');
    for (const k of Object.keys(localStorage)) {
      if (k.startsWith('hissclub_pending_')) pending[k] = localStorage.getItem(k);
    }
  } catch {
    /* localStorage may be blocked; continue trying IndexedDB rescue */
  }
  try {
    const db = await openDB();
    const tx = db.transaction(['documents', 'images', 'history', 'meta'], 'readonly');
    const docs = tx.objectStore('documents').getAll();
    const images = tx.objectStore('images').getAll();
    const history = tx.objectStore('history').getAll();
    const meta = tx.objectStore('meta').getAll();
    db.close();
    tx.oncomplete = () =>
      downloadTextFile(
        'rescue.json',
        JSON.stringify({
          docs: docs.result,
          images: images.result,
          history: history.result,
          meta: meta.result,
          pending,
        }),
        'application/json',
      );
    tx.onabort = () => {
      if (Object.keys(pending).length) {
        downloadTextFile('rescue-pending.json', JSON.stringify({ pending }), 'application/json');
      }
      alert('خواندن اطلاعات ممکن نشد.');
    };
  } catch {
    if (Object.keys(pending).length) {
      downloadTextFile('rescue-pending.json', JSON.stringify({ pending }), 'application/json');
    }
    alert('دسترسی به فضای مرورگر ممکن نشد. داده‌های سایت را پاک نکنید.');
  }
}
async function switchDocument() {
  try {
    const db = await openDB();
    const q = db.transaction('documents').objectStore('documents').getAll();
    db.close();
    q.onsuccess = () => {
      const list = q.result;
      if (!list.length) {
        alert('سند جایگزین پیدا نشد.');
        return;
      }
      const pick = prompt(
        'شماره یک سند دیگر را انتخاب کنید.\n' +
          list.map((d, i) => i + 1 + ' · ' + String(d?.title ?? '')).join('\n'),
      );
      const doc = list[Number(pick) - 1];
      if (doc?.id) {
        saveActiveDocId(doc.id);
        location.reload();
      }
    };
  } catch {
    alert('دسترسی به نوشته‌ها ممکن نشد.');
  }
}
export function Recovery({ errorCode }: { errorCode?: string }) {
  const [copied, setCopied] = React.useState(false);
  const copyReport = async () => {
    const safeReport = JSON.stringify(
      {
        app: 'hissclub',
        version,
        error: errorCode || 'unknown',
        time: new Date().toISOString(),
        platform: typeof navigator !== 'undefined' ? navigator.platform : '',
      },
      null,
      2,
    );
    try {
      await navigator.clipboard.writeText(safeReport);
      setCopied(true);
    } catch {
      downloadTextFile('hissclub-error-report.json', safeReport, 'application/json');
    }
  };
  return (
    <main className="max-w-xl mx-auto p-8 leading-9">
      <h1>خواندن یا نمایش نوشته‌ها انجام نشد</h1>
      <p>
        داده‌های مرورگر را پاک نکنید. تب‌های قدیمی را ببندید و دوباره تلاش کنید. نسخه خام برای نجات
        اطلاعات است و ممکن است نیاز به بررسی داشته باشد.
      </p>
      <div className="flex flex-wrap gap-4 mt-4">
        <button className="underline cursor-pointer" onClick={rescue}>
          دانلود داده خام
        </button>
        <button className="underline cursor-pointer" onClick={() => location.reload()}>
          تلاش دوباره
        </button>
        <button className="underline cursor-pointer" onClick={switchDocument}>
          انتخاب سند دیگر
        </button>
        <button className="underline cursor-pointer" onClick={copyReport}>
          {copied ? 'گزارش پاک‌سازی‌شده کپی شد' : 'کپی گزارش خطای پاک‌سازی‌شده'}
        </button>
        <a href="/contact" className="underline">گزارش مشکل</a>
      </div>
    </main>
  );
}
export class Boundary extends React.Component<React.PropsWithChildren> {
  state: { failed: boolean; errorCode: string } = { failed: false, errorCode: '' };
  static getDerivedStateFromError(error: unknown) {
    const name = error instanceof Error && ['TypeError', 'RangeError', 'SyntaxError', 'ReferenceError', 'Error'].includes(error.name)
      ? error.name : 'RenderError';
    return { failed: true, errorCode: name };
  }
  render() {
    return this.state.failed ? <Recovery errorCode={this.state.errorCode} /> : this.props.children;
  }
}
