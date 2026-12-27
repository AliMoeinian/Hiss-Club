import type { StoredImage } from '../types';

const DB_NAME = 'hissclub_media_v1';
const STORE = 'images';

export function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 2);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const name of ['documents', 'history', 'meta']) {
        if (!db.objectStoreNames.contains(name)) db.createObjectStore(name);
      }
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => {
      req.result.onversionchange = () => req.result.close();
      resolve(req.result);
    };
    req.onblocked = () => reject(Error('تب قدیمی را ببندید'));
    req.onerror = () => reject(req.error);
  });
}

function genImgId(): string {
  return 'img_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
}

/**
 * Compress an uploaded image safely client-side (max 1400px width)
 * so documents stay snappy and `.docx` exports stay lightweight.
 */
async function compressImage(
  file: File,
): Promise<{ dataUrl: string; mime: string; width: number; height: number }> {
  const rawUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('خواندن تصویر ناموفق بود.'));
    el.src = rawUrl;
  });

  if (img.width * img.height > 40000000) throw Error('ابعاد تصویر بیش از حد بزرگ است');
  const maxDim = 1400;
  let { width, height } = img;
  if (width > maxDim || height > maxDim) {
    const ratio = Math.min(maxDim / width, maxDim / height);
    width = Math.max(1, Math.round(width * ratio));
    height = Math.max(1, Math.round(height * ratio));
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('خطا در پردازش تصویر.');

  // Use JPEG for compatibility with Word (.docx) viewers!
  const mime = file.type === 'image/png' && file.size < 450_000 ? 'image/png' : 'image/jpeg';
  if (mime === 'image/jpeg') {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, width, height);
  }
  ctx.drawImage(img, 0, 0, width, height);
  const dataUrl = canvas.toDataURL(mime, 0.84);
  return { dataUrl, mime, width, height };
}

export async function saveImageFile(file: File): Promise<StoredImage> {
  if (file.size > 12 * 1024 * 1024 || !['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
    throw new Error('فقط فایل‌های تصویری (PNG, JPG, WebP) پشتیبانی می‌شوند.');
  }
  const { dataUrl, mime, width, height } = await compressImage(file);
  const record: StoredImage = {
    id: genImgId(),
    name: file.name,
    mime,
    dataUrl,
    width,
    height,
    createdAt: new Date().toISOString(),
  };

  const db = await openDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    db.close();
    tx.objectStore(STORE).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  return record;
}

export async function getImageById(id: string): Promise<StoredImage | null> {
  try {
    const db = await openDB();
    return await new Promise<StoredImage | null>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      db.close();
      const req = tx.objectStore(STORE).get(id);
      req.onsuccess = () => resolve((req.result as StoredImage) || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function getImagesMap(ids: string[]): Promise<Record<string, StoredImage>> {
  const unique = Array.from(new Set(ids));
  const out: Record<string, StoredImage> = {};
  await Promise.all(
    unique.map(async (id) => {
      const img = await getImageById(id);
      if (img) out[id] = img;
    }),
  );
  return out;
}

export function extractImageIdsFromMarkdown(markdown: string): string[] {
  const ids: string[] = [];
  const re = /!\[.*?\]\(hiss-img:(img_[a-zA-Z0-9_]+)\)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(markdown)) !== null) {
    ids.push(m[1]);
  }
  return ids;
}

export function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(',')[1] || '';
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}
