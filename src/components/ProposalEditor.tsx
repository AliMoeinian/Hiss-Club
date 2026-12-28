import { ProposalReferences } from './ProposalReferences';
import {
  referenceLines,
  referenceNumbers,
  referenceLabel,
  referenceText,
} from '../lib/proposalReferences';
import { ImagePicker, ImagePreview, ProposalTable } from './ProposalBlocks';
import { blockPattern } from '../lib/proposalMedia';
import { saveImageFile } from '../lib/imageStore';
import { Table2 } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import { Download, Plus, GraduationCap } from 'lucide-react';
import { degrees, type Proposal } from '../types';
import form from '../proposal.json';
import './proposal.css';

const range = (count: number) => Array.from({ length: count }, (_, i) => i);
const ordinal = (i: number) => (i + 1).toLocaleString('fa');
type Fields = Proposal['fields'];

export function ProposalEditor({
  proposal,
  onChange,
  onCreate,
}: {
  proposal: Proposal;
  onChange: (fields: Fields) => void;
  onCreate: () => void;
}) {
  const { fields: f, degree } = proposal;
  const b = degree === 'bachelor';
  const latestFields = useRef<Fields | null>(f);
  useLayoutEffect(() => {
    latestFields.current = f;
    return () => {
      latestFields.current = null;
    };
  }, [f]);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (key: string, value: string) => onChange({ ...f, [key]: value });
  const advisors = Math.min(10, Number(f.advisors) || 1);
  const questions = b ? form.b : form.g;
  const refKey = 'answer' + (questions.length - 1);
  const refLines = referenceLines(f[refKey]);
  const refNumbers = referenceNumbers(refLines);
  const selectedRef = useRef(0);
  function selection(key: string) {
    const index = key === refKey ? Math.min(selectedRef.current, refLines.length - 1) : 0;
    const area = document.getElementById(index ? key + '-' + index : key) as HTMLTextAreaElement;
    const offset = refLines.slice(0, index).reduce((n, s) => n + s.length + 1, 0);
    return { area, pos: offset + area.selectionEnd, offset };
  }
  function cite(key: string, n: number) {
    const { area, pos } = selection(key);
    const token = referenceLabel(n);
    const value = f[key] || '';
    set(key, value.slice(0, pos) + token + value.slice(pos));
    requestAnimationFrame(() => {
      area.focus();
      area.setSelectionRange(pos + token.length, pos + token.length);
    });
  }
  const input = (key: string, label: string, ltr = false) => (
    <label key={key}>
      {label}
      <input
        name={key}
        dir={ltr ? 'ltr' : 'rtl'}
        type="text"
        value={f[key] || ''}
        onChange={(e) => set(key, e.target.value)}
      />
    </label>
  );
  const choices = (labels: Fields, exclusive = false) => (
    <div className="flex flex-wrap gap-4 my-3">
      {Object.entries(labels).map(([key, label]) => (
        <label className="flex gap-2 items-center" key={key}>
          <input
            type="checkbox"
            checked={f[key] === '☑'}
            onChange={(e) =>
              onChange({
                ...f,
                ...(exclusive ? Object.fromEntries(Object.keys(labels).map((k) => [k, ''])) : {}),
                [key]: e.target.checked ? '☑' : '',
              })
            }
          />
          {label}
        </label>
      ))}
    </div>
  );
  async function upload(file: File, done: (id: string) => void) {
    setUploading(true);
    setError('');
    try {
      if (file.size > 12 * 1024 * 1024) throw Error('حجم تصویر باید کمتر از ۱۲ مگابایت باشد.');
      const img = await saveImageFile(file);
      if (!latestFields.current) return;
      if (latestFields.current !== f && JSON.stringify(latestFields.current) !== JSON.stringify(f)) {
        setError('هنگام بارگذاری، نسخهٔ نوشته تغییر کرد. لطفاً تصویر را دوباره انتخاب کنید.');
        return;
      }
      done(img.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'بارگذاری ناموفق بود.');
    } finally {
      setUploading(false);
    }
  }
  function insertBlock(key: string, kind: 'شکل' | 'جدول', file?: File) {
    const { area, pos, offset } = selection(key);

    const text = f[key] || '';
    let n = 1;
    while (f['figure' + n] || f['table' + n]) n++;
    const token = '[[' + kind + ' ' + n + ']]';
    const before = text.slice(0, pos),
      after = text.slice(pos);
    const start = before + (before && !before.endsWith('\n') ? '\n' : '') + token + '\n';
    const add = (data: string) => {
      onChange({ ...f, [key]: start + after, [(file ? 'figure' : 'table') + n]: data });
      requestAnimationFrame(() => {
        area.focus({ preventScroll: true });
        area.setSelectionRange(start.length - offset, start.length - offset);
      });
    };
    if (file) void upload(file, add);
    else add(JSON.stringify(range(3).map(() => ['', '', ''])));
  }
  function removeBlock(key: string, token: string, n: string) {
    if (!confirm('این مورد از بخش حذف شود؟')) return;
    const next = { ...f, [key]: f[key].replaceAll(token, '') };
    if (!Object.keys(next).some((k) => /^answer\d+$/.test(k) && next[k].includes(token))) {
      for (const prefix of ['figure', 'table', 'caption', 'width']) delete next[prefix + n];
    }
    onChange(next);
  }
  async function download() {
    setBusy(true);
    setError('');
    try {
      await (await import('../lib/proposalExport')).downloadProposal(proposal);
    } catch (err) {
      setError(
        err instanceof Error && /^[آ-ی]/.test(err.message)
          ? err.message
          : 'دریافت فایل انجام نشد. اتصال و دسترسی به قالب را بررسی کنید و دوباره تلاش کنید.',
      );
    } finally {
      setBusy(false);
    }
  }
  function insertNote(key: string) {
    const { area, pos, offset } = selection(key);
    const note = window.prompt('متن پاورقی را وارد کنید');
    if (!note?.trim()) return;
    let n = 1;
    while ('fn' + n in f) n++;
    const token = '[^' + n + ']';

    onChange({
      ...f,
      [key]: (f[key] || '').slice(0, pos) + token + (f[key] || '').slice(pos),
      ['fn' + n]: note.trim(),
    });
    requestAnimationFrame(() => {
      area.focus();
      area.setSelectionRange(pos - offset + token.length, pos - offset + token.length);
    });
  }
  return (
    <main className="proposal relative z-10 w-full max-w-4xl mx-auto px-4 sm:px-8 pt-8 pb-24">
      <div className="flex flex-wrap gap-4 justify-between items-center mb-5">
        <div>
          <div className="flex items-center gap-2 text-[var(--accent)]">
            <GraduationCap size={19} />
            دانشگاه اصفهان
          </div>
          <h1 className="font-bold text-xl mt-1">
            {b ? 'پروژه پایانی کارشناسی' : 'پیشنهاده پایان‌نامه ' + degrees[degree]}
          </h1>
        </div>
        <div className="flex gap-3 items-center">
          <button onClick={onCreate}>
            <Plus size={15} />
            پروپوزال جدید
          </button>
          <button className="primary" disabled={busy || uploading} onClick={download}>
            <Download size={16} />
            {busy ? 'در حال آماده‌سازی…' : 'دانلود Word'}
          </button>
        </div>
      </div>
      <p className="text-xs text-[var(--ink-muted)] leading-6">
        در Word شمارهٔ صفحه‌ها فارسی است و پاورقی‌های هر صفحه از ۱ شروع می‌شوند. برای نمایش درست، فونت‌های
        B Zar و Times New Roman را نصب داشته باشید.{' '}
        <a href="/proposal/" target="_blank" rel="noopener noreferrer" className="underline">
          راهنمای پروپوزال
        </a>
      </p>
      {error && (
        <p className="sticky top-16 z-20 bg-[var(--bg)]" role="alert">
          {error}
        </p>
      )}
      <fieldset disabled={uploading} className="min-w-0">
        <details open>
          <summary>عنوان و مشخصات دانشجو</summary>
          <div className="pair">
            {input('title', 'عنوان فارسی')}
            {input('english', 'عنوان انگلیسی', true)}
            {input('name', 'نام و نام خانوادگی')}
            {input('student', 'شماره دانشجویی')}
            {input('faculty', 'دانشکده')}
            {!b && input('field', 'رشته')}
            {input('major', 'گرایش')}
            {b && input('credits', 'تعداد واحدهای گذرانده‌شده')}

            {b && (
              <>
                {input('number', 'شماره')}
                {input('date', 'تاریخ')}
              </>
            )}
          </div>
          <div className="media">
            <strong>امضای دانشجو</strong>
            {f.signatureImage && <ImagePreview id={f.signatureImage} alt="امضای دانشجو" />}
            <ImagePicker
              label={f.signatureImage ? 'تعویض تصویر امضا' : 'بارگذاری تصویر امضا'}
              upload={(file) =>
                upload(file, (id) => onChange({ ...f, signatureImage: id, includeEthics: '' }))
              }
            />
            {f.signatureImage && (
              <button onClick={() => onChange({ ...f, signatureImage: '', includeEthics: '' })}>
                حذف امضا
              </button>
            )}
            <p className="text-xs text-[var(--ink-muted)]">
              عکس امضا را با حاشیهٔ کم انتخاب کنید. تصویر در همین مرورگر، نسخهٔ پشتیبان و فایل Word قرار
              می‌گیرد. جای امضای استادان خالی می‌ماند.
            </p>
          </div>
        </details>
        <details>
          <summary>{b ? 'استادان راهنما و نظر شورای گروه' : 'استادان راهنما و مشاور'}</summary>
          {range(advisors).map((i) => (
            <div className="pair" key={i}>
              {input('advisor' + i, 'نام استاد ' + ordinal(i))}
              {!b && (
                <>
                  {input('institution' + i, 'دانشگاه و گروه آموزشی یا مؤسسه')}
                  {input('specialty' + i, 'تخصص')}
                  {input('role' + i, 'راهنما یا مشاور')}
                </>
              )}
            </div>
          ))}
          {advisors < 10 && (
            <button onClick={() => set('advisors', String(advisors + 1))}>+ افزودن استاد</button>
          )}
          {advisors > 1 && (
            <button
              onClick={() => {
                const next = { ...f, advisors: String(advisors - 1) } as Fields;
                for (const key of ['advisor', 'role', 'institution', 'specialty', 'sign'])
                  delete next[key + (advisors - 1)];
                onChange(next);
              }}
            >
              حذف ردیف آخر
            </button>
          )}
          {b && (
            <>
              <div className="pair">
                {input('opinion', 'نظر استادان راهنما')}

                {input('meeting', 'تاریخ جلسه')}
                {input('group', 'گروه مهندسی')}
              </div>
              {choices(
                {
                  vote0: 'تصویب',
                  vote1: 'تصویب مشروط',
                  vote2: 'بررسی مجدد',
                  vote3: 'عدم تصویب',
                },
                true,
              )}
              {input('conditions', 'شرایط یا دلایل')}
            </>
          )}
        </details>
        {!b && (
          <>
            <details>
              <summary>ایرانداک، حمایت پژوهشی و شناسه اخلاق</summary>
              <div className="pair">
                {input('match', 'شماره ثبت همانندجویی')}
                {input('matchDate', 'تاریخ همانندجویی')}
                {input('final', 'شماره ثبت نهایی')}
                {input('finalDate', 'تاریخ ثبت نهایی')}
                {input('sponsor', 'سازمان حمایت‌کننده')}
                {input('support', 'نوع حمایت یا شماره و مبلغ قرارداد')}
                {input('ethicsId', 'شناسه اخلاق در پژوهش')}
              </div>
              {choices({ yes: 'نیاز دارد', no: 'نیاز ندارد' }, true)}
              <h3>نوع تحقیق</h3>
              {choices({
                basic: 'بنیادی',
                development: 'توسعه‌ای',
                applied: 'کاربردی',
              })}
            </details>
            <details>
              <summary>کلیدواژه‌ها</summary>
              <div className="pair">
                {range(5).flatMap((i) => [
                  input('fa' + i, 'فارسی ' + ordinal(i)),
                  input('en' + i, 'انگلیسی ' + ordinal(i), true),
                ])}
              </div>
            </details>
          </>
        )}
        {questions.map((question, i) => {
          const key = 'answer' + i;
          const blocks = [...new Set(Array.from((f[key] || '').matchAll(blockPattern), (m) => m[0]))];
          const notes = [...new Set(Array.from((f[key] || '').matchAll(/\[\^(\d+)\]/g), (m) => m[1]))];
          return (
            <section key={key}>
              <h2>
                <label htmlFor={key}>{question}</label>
              </h2>
              {!b && i === 8 ? (
                <div className="overflow-auto">
                  <table>
                    <thead>
                      <tr>
                        <th rowSpan={2}>مراحل پژوهش</th>
                        <th colSpan={12}>زمان مورد نیاز بر حسب ماه</th>
                      </tr>
                      <tr>
                        {range(12).map((j) => (
                          <th key={j}>{ordinal(j)}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {range(8).map((r) => (
                        <tr key={r}>
                          <td>
                            <input
                              type="text"
                              aria-label={'مرحله ' + ordinal(r)}
                              value={f['stage' + r] || ''}
                              onChange={(e) => set('stage' + r, e.target.value)}
                            />
                          </td>
                          {range(12).map((c) => {
                            const id = 'm' + r + '_' + c;
                            return (
                              <td key={id}>
                                <input
                                  type="checkbox"
                                  aria-label={'مرحله ' + ordinal(r) + ' ماه ' + ordinal(c)}
                                  checked={!!f[id]}
                                  onChange={(e) => set(id, e.target.checked ? '✓' : '')}
                                />
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <>
                  {key === refKey ? (
                    <ProposalReferences
                      fields={f}
                      field={key}
                      onChange={onChange}
                      selectRow={(i) => {
                        selectedRef.current = i;
                      }}
                    />
                  ) : (
                    <>
                      <textarea
                        id={key}
                        rows={5}
                        dir="rtl"
                        value={f[key] || ''}
                        onChange={(e) => set(key, e.target.value)}
                        placeholder="اینجا بنویسید…"
                      />
                      {refNumbers.some(Boolean) && (
                        <select
                          aria-label={'درج ارجاع در ' + question}
                          className="max-w-full rounded-lg bg-[var(--bg)] p-2"
                          value=""
                          onChange={(e) => {
                            if (e.target.value) cite(key, Number(e.target.value));
                          }}
                        >
                          <option value="">درج ارجاع</option>
                          {refLines.map((line, j) =>
                            refNumbers[j] ? (
                              <option key={j} value={refNumbers[j]}>
                                {referenceLabel(refNumbers[j])} {referenceText(line).slice(0, 70)}
                              </option>
                            ) : null,
                          )}
                        </select>
                      )}
                    </>
                  )}
                  <div className="proposal-actions">
                    <button type="button" onClick={() => insertNote(key)}>
                      <Plus size={16} />
                      افزودن پاورقی
                    </button>
                    <ImagePicker label="افزودن شکل" upload={(file) => insertBlock(key, 'شکل', file)} />
                    <button type="button" onClick={() => insertBlock(key, 'جدول')}>
                      <Table2 size={16} />
                      افزودن جدول
                    </button>
                  </div>
                  {blocks.length > 0 && (
                    <p className="text-xs text-[var(--ink-muted)]">
                      برای جابه‌جایی، نشانۀ داخل دو کروشه را در متن به محل دلخواه منتقل کنید. شکل‌ها و
                      جدول‌ها در Word به ترتیب حضور شماره می‌گیرند.
                    </p>
                  )}
                  {blocks.map((token) => {
                    const [, kind, n] = Array.from(token.matchAll(blockPattern))[0];
                    const image = kind === 'شکل';
                    const width = Number(f['width' + n]) || 85;
                    return (
                      <div key={token} className="media">
                        <strong>{token}</strong>
                        {image ? (
                          <>
                            <ImagePreview id={f['figure' + n]} alt={kind + ' ' + n} width={width} />
                            <label className="flex gap-3 items-center">
                              عرض شکل {width}٪
                              <input
                                type="range"
                                min="15"
                                max="100"
                                value={width}
                                onChange={(e) => set('width' + n, e.target.value)}
                              />
                            </label>
                            <ImagePicker
                              label="تعویض شکل"
                              upload={(file) => upload(file, (id) => set('figure' + n, id))}
                            />
                          </>
                        ) : (
                          <ProposalTable
                            raw={f['table' + n]}
                            change={(value) => set('table' + n, value)}
                          />
                        )}
                        {input('caption' + n, image ? 'زیرنویس شکل' : 'عنوان جدول')}
                        <button onClick={() => removeBlock(key, token, n)}>حذف {kind}</button>
                      </div>
                    );
                  })}
                  {notes.length > 0 && (
                    <p className="text-xs text-[var(--ink-muted)]">
                      عدد داخل کروشه شناسهٔ ویرایش است. Word شمارهٔ نهایی را بعد از صفحه‌بندی تعیین می‌کند.
                    </p>
                  )}
                  {notes.map((n) => input('fn' + n, 'متن پاورقی [^' + n + ']'))}
                </>
              )}
            </section>
          );
        })}
        {!b && (
          <details>
            <summary>منشور اخلاق پژوهش</summary>
            {form.charter.map((t) => (
              <p key={t}>{t}</p>
            ))}
            {f.signatureImage && (
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={f.includeEthics === 'yes'}
                  onChange={(e) => set('includeEthics', e.target.checked ? 'yes' : '')}
                />
                تصویر امضای من در منشور اخلاق پژوهش هم درج شود
              </label>
            )}
          </details>
        )}
      </fieldset>
    </main>
  );
}
