/**
 * Generates compact lazy-loaded Persian spellcheck assets under `public/spell/`
 * from upstream MIT-licensed sources:
 *  - mallahyari/ghalatyab (`rules/rules.json`, MIT)
 *  - roshan-research/hazm (`hazm-words.dat`, `hazm-verbs.dat`, MIT)
 *
 * Usage:
 *   node scripts/build-spell-assets.mjs <path-to-upstream-dir>
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const srcDir = process.argv[2];
if (!srcDir) {
  console.error('Usage: node scripts/build-spell-assets.mjs <upstream-dir>');
  process.exit(1);
}

const outDir = 'public/spell';
mkdirSync(outDir, { recursive: true });

// 1. Copy & minify ghalatyab rules.json
const rawRules = JSON.parse(readFileSync(join(srcDir, 'rules.json'), 'utf8'));
const rulesJson = JSON.stringify(rawRules);
writeFileSync(join(outDir, 'rules.json'), rulesJson, 'utf8');

// Helper: normalize bare Persian characters (matches src/lib/spellcheck.ts)
const bare = (w) =>
  w
    .replace(/[\u064b-\u0655\u0670]/g, '')
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .trim();

const PERSIAN_SINGLE = /^[آأإءا-غف-کگپچژۀی]{2,}$/;

// Known misspellings from ghalatyab must NEVER enter the valid dictionary
const knownWrong = new Set(Object.keys(rawRules.wrong || {}).map(bare));

// 2. Build frequency-ranked valid Persian dictionary from hazm-words.dat
const freqMap = new Map();
const wordsRaw = readFileSync(join(srcDir, 'hazm-words.dat'), 'utf8').split(/\r?\n/);
for (const line of wordsRaw) {
  if (!line) continue;
  const [wordRaw, freqRaw] = line.split('\t');
  if (!wordRaw) continue;
  const w = bare(wordRaw);
  const freq = Number(freqRaw) || 0;
  if (freq < 200) continue; // drop ultra-rare/noisy entries to keep asset tiny & accurate
  if (!PERSIAN_SINGLE.test(w)) continue;
  if (knownWrong.has(w)) continue;
  const prev = freqMap.get(w) ?? 0;
  if (freq > prev) freqMap.set(w, freq);
}

// 3. Add core verb forms & past participles from hazm-verbs.dat so conjugated verbs never false-positive
const pastEndings = ['م', 'ی', '', 'ه', 'یم', 'ید', 'ند'];
const presEndings = ['م', 'ی', 'د', 'یم', 'ید', 'ند'];
const verbsRaw = readFileSync(join(srcDir, 'hazm-verbs.dat'), 'utf8').split(/\r?\n/);
for (const line of verbsRaw) {
  const t = line.trim();
  if (!t || t.startsWith('#')) continue;
  const [pastRaw, presRaw] = t.split('#');
  const add = (w) => {
    const bw = bare(w);
    if (!PERSIAN_SINGLE.test(bw) || knownWrong.has(bw)) return;
    if (!freqMap.has(bw)) freqMap.set(bw, 100);
  };
  if (pastRaw) {
    const p = pastRaw.split(' یا ')[0].trim();
    for (const e of pastEndings) add(p + e);
  }
  if (presRaw) {
    const pr = presRaw.split(' یا ')[0].trim();
    for (const e of presEndings) {
      if (pr.startsWith('آ')) {
        add('بیا' + pr.slice(1) + e);
        add('نیا' + pr.slice(1) + e);
      } else if (pr.startsWith('ا')) {
        add('بی' + pr.slice(1) + e);
        add('نی' + pr.slice(1) + e);
        add('ب' + pr + e);
        add('ن' + pr + e);
      } else {
        add('ب' + pr + e);
        add('ن' + pr + e);
      }
    }
  }
}

// 4. Add essential everyday & modern Persian/tech words so common prose never false-positives
const extraValid = [
  'هیس', 'هیس‌کلاب', 'وبسایت', 'ایمیل', 'لینک', 'دیتابیس', 'کدنویسی', 'فرانت‌اند',
  'بک‌اند', 'پروپوزال', 'فایل', 'پشتیبان', 'بکاپ', 'ویراستار', 'ویراستاری',
  'تایپ', 'تایپی', 'پاورقی', 'ارجاع', 'مقاله', 'چکیده', 'کلیپ‌بورد', 'مرورگر',
  'دیالوگ', 'اسکرین‌شات', 'آنلاین', 'آفلاین', 'لپ‌تاپ', 'موبایل', 'تبلت',
  'نوت‌بوک', 'تلگرام', 'اینستاگرام', 'واتساپ', 'گیت‌هاب', 'پایتون', 'جاوااسکریپت',
  'تایپ‌اسکریپت', 'ری‌اکت', 'حضور', 'پیدا', 'کنم', 'کنید', 'کنند', 'کنیم', 'کنی',
  'می‌خواهم', 'می‌خواهی', 'می‌خواهد', 'می‌خواهیم', 'می‌خواهید', 'می‌خواهند',
  'گذاشتم', 'گذاشتی', 'گذاشت', 'گذاشتیم', 'گذاشتید', 'گذاشتند', 'می‌گذارم',
  'برگزار', 'می‌گزارم', 'نماز', 'ناب', 'قانون‌گذار', 'سپاس‌گزارم', 'پژوهش',
  'پژوهشی', 'دانشگاهی', 'دانشجو', 'دانشجویان', 'استاد', 'استادان', 'پایان‌نامه',
  'الان',
  // Core Persian copula & auxiliary conjugations (skipped via #هست comment in hazm-verbs.dat)
  'است', 'هست', 'هستم', 'هستی', 'هستیم', 'هستید', 'هستند',
  'نیست', 'نیستم', 'نیستی', 'نیستیم', 'نیستید', 'نیستند',
  'بود', 'بودم', 'بودی', 'بودیم', 'بودید', 'بودند',
  'نبود', 'نبودم', 'نبودی', 'نبودیم', 'نبودید', 'نبودند',
  'باشد', 'باشم', 'باشی', 'باشیم', 'باشید', 'باشند',
  'نباشد', 'نباشم', 'نباشی', 'نباشیم', 'نباشید', 'نباشند',
  'شد', 'شدم', 'شدی', 'شدیم', 'شدید', 'شدند',
  'شود', 'شوم', 'شوی', 'شویم', 'شوید', 'شوند',
  'کرد', 'کردم', 'کردی', 'کردیم', 'کردید', 'کردند',
  'دارم', 'داری', 'دارد', 'داریم', 'دارید', 'دارند',
  'ندارم', 'نداری', 'ندارد', 'نداریم', 'ندارید', 'ندارند',
  'داشتم', 'داشتی', 'داشت', 'داشتیم', 'داشتید', 'داشتند',
  'توانم', 'توانی', 'تواند', 'توانیم', 'توانید', 'توانند',
  'بنویسم', 'بنویسی', 'بنویسد', 'بنویسیم', 'بنویسید', 'بنویسند',
  'بخوانم', 'بخوانی', 'بخواند', 'بخوانیم', 'بخوانید', 'بخوانند',
  'خودم', 'خودت', 'خودش', 'خودمان', 'خودتان', 'خودشان',
  'بیشتر', 'بیشتری', 'کمتر', 'کمتری', 'بهتر', 'بهتری', 'بهترین', 'بالاتر', 'بالاتری',
  'مهم‌ترین', 'پیشنهاده', 'مسئله', 'آورده', 'آمده', 'کرده', 'شده', 'بوده', 'نبوده',
  'نشده', 'نکرده', 'رفته', 'گفته', 'داشته', 'دیده', 'نوشته', 'خوانده', 'مانده', 'یافته',
  'گرفته', 'داده', 'گذاشته', 'برده', 'زده', 'خورده', 'تازه‌ای', 'ایده‌های',
];
for (const w of extraValid) {
  const bw = bare(w);
  if (!bw.includes('\u200c') && !knownWrong.has(bw)) {
    freqMap.set(bw, Math.max(freqMap.get(bw) ?? 0, 500000));
  }
}

// Sort descending by frequency so array index === rank (ultra compact!)
const words = Array.from(freqMap.entries())
  .sort((a, b) => b[1] - a[1])
  .map(([w]) => w);

const dictJson = JSON.stringify({ v: 1, words });
writeFileSync(join(outDir, 'dict.json'), dictJson, 'utf8');

const rulesGz = gzipSync(Buffer.from(rulesJson, 'utf8')).length;
const dictGz = gzipSync(Buffer.from(dictJson, 'utf8')).length;

console.log(
  JSON.stringify(
    {
      rulesBytes: Buffer.byteLength(rulesJson, 'utf8'),
      rulesGzipKB: +(rulesGz / 1024).toFixed(1),
      dictWords: words.length,
      dictBytes: Buffer.byteLength(dictJson, 'utf8'),
      dictGzipKB: +(dictGz / 1024).toFixed(1),
      totalGzipKB: +((rulesGz + dictGz) / 1024).toFixed(1),
      sanity: {
        hasHozur: freqMap.has('حضور'),
        hasHozurTypo: freqMap.has('حزور'),
        hasGozashtam: freqMap.has('گذاشتم'),
        hasGozashtamTypo: freqMap.has('گزاشتم'),
        hasMikham: freqMap.has('میخام'),
        hasPeyda: freqMap.has('پیدا'),
      },
    },
    null,
    2,
  ),
);
