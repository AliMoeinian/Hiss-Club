import { referenceText, referenceLines } from './proposalReferences';

export type ReferenceSheet = { name: string; rows: string[][] };
const clean = (s: string) => referenceText(s.replace(/[\r\n]+/g, ' '));
const nonempty = (r: string[]) => r.some((s) => s.trim());
export function pastedReferences(text: string) {
  return referenceLines(text).map(clean).filter(Boolean);
}
export function readCSV(text: string) {
  const input = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const first = input.split('\n', 1)[0].replace(/"(?:[^"]|"")*"/g, '');
  const separator = first.includes('\t') ? '\t' : first.includes(';') ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [],
    field = '',
    quoted = false;
  for (let i = 0; i <= input.length; i++) {
    const c = input[i] ?? '\n';
    if (quoted) {
      if (c !== '"') field += c;
      else if (input[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = false;
    } else if (c === '"' && !field.trim()) {
      quoted = true;
      field = '';
    } else if (c === separator || c === '\n') {
      row.push(field.trim());
      field = '';
      if (row.length > 512) throw Error('تعداد ستون‌های فایل بیش از حد مجاز است.');
      if (c === '\n') {
        if (nonempty(row)) rows.push(row);
        row = [];
        if (rows.length > 20000) throw Error('فایل را به چند قسمت کوچک‌تر تقسیم کنید.');
      }
    } else field += c;
  }
  if (quoted) throw Error('علامت نقل‌قول در فایل CSV بسته نشده است.');
  return rows;
}
export function sheetDefaults(rows: string[][]) {
  const labels = (rows[0] || []).map((v) =>
    v
      .trim()
      .toLowerCase()
      .replace(/[\s_\u200c-]+/g, ''),
  );
  const column = labels.findIndex((v) =>
    /^(references?|fullreference|citation|formattedcitation|bibliography|منبع|منابع|مرجع|مراجع|متنمرجع|متنمنبع|رفرنس)$/.test(
      v,
    ),
  );
  const header =
    column >= 0 ||
    labels.some((v) =>
      /^(authors?|title|year|doi|journal|عنوان|سال|نویسنده|نویسندگان|ردیف|شماره)$/.test(v),
    );
  return { header, column };
}
export function sheetReferences(rows: string[][], header: boolean, column: number) {
  const start = header ? 1 : 0;
  const skipIndex =
    header && /^(?:#|no\.?|index|id|number|ردیف|شماره)$/i.test(rows[0]?.[0]?.trim() || '');
  return rows
    .slice(start)
    .map((row) =>
      clean(
        column >= 0
          ? (row[column] ?? '')
          : row
              .slice(skipIndex ? 1 : 0)
              .map((s) => s.trim())
              .filter(Boolean)
              .join(', '),
      ),
    )
    .filter(Boolean);
}

export async function readReferenceFile(file: File): Promise<ReferenceSheet[]> {
  if (!file.size) throw Error('فایل خالی است.');
  if (file.size > 8 * 1024 * 1024) throw Error('حجم فایل باید حداکثر ۸ مگابایت باشد.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (/\.(csv|txt|tsv)$/i.test(file.name)) {
    let text: string;
    try {
      text = new TextDecoder(bytes[0] === 255 && bytes[1] === 254 ? 'utf-16le' : 'utf-8', {
        fatal: true,
      }).decode(bytes);
    } catch {
      text = new TextDecoder('windows-1256').decode(bytes);
    }
    return [
      {
        name: file.name,
        rows: /\.txt$/i.test(file.name)
          ? referenceLines(text)
              .filter((v) => v.trim())
              .map((v) => [v])
          : readCSV(text),
      },
    ];
  }
  if (!/\.xlsx$/i.test(file.name))
    throw Error('فایل Excel را با پسوند XLSX ذخیره کنید یا CSV و TXT انتخاب کنید.');
  return (await import('./referenceWorkbook')).readWorkbook(bytes);
}
