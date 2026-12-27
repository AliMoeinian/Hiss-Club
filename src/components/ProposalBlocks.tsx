import { useEffect, useState } from 'react';
import { getImageById } from '../lib/imageStore';
import { readCells } from '../lib/proposalMedia';
import { ImagePlus } from 'lucide-react';

export function ImagePicker({ label, upload }: { label: string; upload: (file: File) => void }) {
  return (
    <label className="proposal-upload">
      <ImagePlus size={16} />
      {label}
      <input
        type="file"
        accept="image/jpeg,image/png,image/webp"
        aria-label={label}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) upload(file);
        }}
      />
    </label>
  );
}
export function ImagePreview({ id, alt, width = 100 }: { id: string; alt: string; width?: number }) {
  const [url, setUrl] = useState<string | null>();
  useEffect(() => {
    let alive = true;
    setUrl(undefined);
    getImageById(id).then((img) => {
      if (alive) setUrl(img?.dataUrl ?? null);
    });
    return () => {
      alive = false;
    };
  }, [id]);
  return url ? (
    <img
      className="mx-auto my-3 object-contain rounded-lg bg-white"
      style={{ width: width + '%', maxHeight: alt === 'امضای دانشجو' ? 85 : 340 }}
      src={url}
      alt={alt}
    />
  ) : url === null ? (
    <p role="alert">تصویر در این مرورگر پیدا نشد. دوباره بارگذاری کنید.</p>
  ) : null;
}

export function ProposalTable({ raw, change }: { raw: string; change: (raw: string) => void }) {
  const rows = readCells(raw);
  const cols = rows[0]?.length || 0;
  const [message, setMessage] = useState('');
  const save = (next: string[][]) => {
    if (next.length > 500 || next[0].length > 24) {
      setMessage('حداکثر ۵۰۰ ردیف و ۲۴ ستون مجاز است.');
      return;
    }
    setMessage('');
    change(JSON.stringify(next));
  };
  if (!cols) return <p role="alert">اطلاعات جدول قابل خواندن نیست.</p>;
  function paste(text: string, r: number, c: number) {
    const data = text
      .replace(/\r/g, '')
      .replace(/\n$/, '')
      .split('\n')
      .map((s) => s.split('\t'));
    const width = Math.max(cols, ...data.map((row) => row.length + c));
    const height = Math.max(rows.length, r + data.length);
    if (width > 24 || height > 500) {
      setMessage('حداکثر ۵۰۰ ردیف و ۲۴ ستون مجاز است.');
      return;
    }
    save(
      Array.from({ length: height }, (_, i) =>
        Array.from({ length: width }, (_, j) => data[i - r]?.[j - c] ?? rows[i]?.[j] ?? ''),
      ),
    );
  }
  return (
    <>
      <p className="text-xs text-[var(--ink-muted)]">
        ردیف اول عنوان ستون‌هاست. برای انتقال از اکسل، خانه‌ها را کپی و در یک خانه جای‌گذاری کنید.
      </p>
      <div className="overflow-auto max-h-96">
        <table className="custom-grid">
          <tbody>
            {rows.map((row, i) => (
              <tr key={i}>
                {row.map((value, j) => (
                  <td key={j}>
                    <input
                      type="text"
                      dir="auto"
                      aria-label={'ردیف ' + (i + 1) + ' ستون ' + (j + 1)}
                      value={value}
                      onPaste={(e) => {
                        const text = e.clipboardData.getData('text/plain');
                        if (/[\n\t]/.test(text)) {
                          e.preventDefault();
                          paste(text, i, j);
                        }
                      }}
                      onChange={(e) => {
                        rows[i][j] = e.target.value;
                        save(rows);
                      }}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button onClick={() => save([...rows, Array(cols).fill('')])}>+ ردیف</button>
      <button onClick={() => save(rows.map((r) => [...r, '']))}>+ ستون</button>
      <button
        disabled={rows.length === 1}
        onClick={() => {
          if (!rows.at(-1)?.some(Boolean) || confirm('ردیف آخر حذف شود؟')) save(rows.slice(0, -1));
        }}
      >
        حذف ردیف آخر
      </button>
      <button
        disabled={cols === 1}
        onClick={() => {
          if (!rows.some((r) => r.at(-1)) || confirm('ستون آخر حذف شود؟'))
            save(rows.map((r) => r.slice(0, -1)));
        }}
      >
        حذف ستون آخر
      </button>
      {message && <p role="alert">{message}</p>}
    </>
  );
}
