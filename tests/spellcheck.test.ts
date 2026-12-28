import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import {
  applyBatchSpellFixes,
  applySpellFix,
  createSpellEngine,
  type GhalatyabRules,
  type SpellDict,
} from '../src/lib/spellcheck';

const rules = JSON.parse(readFileSync('public/spell/rules.json', 'utf8')) as GhalatyabRules;
const dict = JSON.parse(readFileSync('public/spell/dict.json', 'utf8')) as SpellDict;
const engine = createSpellEngine(rules, dict);

describe('Persian smart spellcheck engine (v0.7.0)', () => {
  test('catches classic ghalatyab misspelling (گزاشتم -> گذاشتم)', () => {
    const issues = engine.checkBlock('b1', 'کتاب را روی میز گزاشتم');
    const hit = issues.find((i) => i.word === 'گزاشتم');
    expect(hit).toBeDefined();
    expect(hit?.suggestions[0]).toBe('گذاشتم');
  });

  test('catches unseen homophone error حزور -> حضور even without rules.json entry', () => {
    const issues = engine.checkBlock('b2', 'میخام حزور پیدا کنم', { informalMode: false });
    const hozur = issues.find((i) => i.word === 'حزور');
    expect(hozur).toBeDefined();
    expect(hozur?.kind).toBe('phonetic');
    expect(hozur?.suggestions).toContain('حضور');
    // Informal word stays quiet when informalMode is OFF
    expect(issues.find((i) => i.word === 'میخام')).toBeUndefined();
  });

  test('detects informal word میخام -> می‌خواهم only when informalMode is ON', () => {
    const issues = engine.checkBlock('b3', 'میخام حزور پیدا کنم', { informalMode: true });
    const mikham = issues.find((i) => i.word === 'میخام');
    expect(mikham).toBeDefined();
    expect(mikham?.kind).toBe('informal');
    expect(mikham?.suggestions).toContain('می‌خواهم');
    expect(issues.find((i) => i.word === 'حزور')?.suggestions).toContain('حضور');
  });

  test('detects missing half-space (کتاب ها، می روم، بزرگ تر، میییی خوام)', () => {
    const s1 = engine.checkBlock('h1', 'کتاب ها را خواندم');
    expect(s1.find((i) => i.word === 'کتاب ها')?.suggestions[0]).toBe('کتاب\u200cها');

    const s2 = engine.checkBlock('h2', 'من می روم و بزرگ تر می‌شوم');
    expect(s2.find((i) => i.word === 'می روم')?.suggestions[0]).toBe('می\u200cروم');
    expect(s2.find((i) => i.word === 'بزرگ تر')?.suggestions[0]).toBe('بزرگ\u200cتر');

    const s3 = engine.checkBlock('h3', 'میییی خوام بنویسم');
    expect(s3.find((i) => i.word === 'میییی خوام')?.suggestions[0]).toBe('میییی\u200cخوام');
  });

  test('detects Arabic ي/ك and context neighbour pairs while sparing keep exceptions', () => {
    const ar = engine.checkBlock('a1', 'اين كتاب فارسی است');
    expect(ar.find((i) => i.word === 'اين')?.suggestions[0]).toBe('این');
    expect(ar.find((i) => i.word === 'كتاب')?.suggestions[0]).toBe('کتاب');

    const ctx = engine.checkBlock('c1', 'چرخه حیاط در طبیعت مهم است و قانون\u200cگزار تصویب کرد');
    expect(ctx.find((i) => i.word === 'حیاط')?.suggestions[0]).toBe('حیات');
    expect(ctx.find((i) => i.word === 'گزار')?.suggestions[0]).toBe('گذار');

    // Exceptions must NOT be flagged
    expect(engine.checkBlock('k1', 'می ناب نوشیدم')).toEqual([]);
    expect(engine.checkBlock('k2', 'نماز می‌گزارم')).toEqual([]);
    expect(engine.checkBlock('k3', 'من الان آماده نوشتن هستم و می‌خواهم مقاله خودم را با دقت بخوانم.')).toEqual([]);
  });

  test('detects edit-distance-1 typo (کیفبت -> کیفیت) and transpositions', () => {
    const issues = engine.checkBlock('t1', 'کیفبت نوشته عالی است');
    const hit = issues.find((i) => i.word === 'کیفبت');
    expect(hit).toBeDefined();
    expect(hit?.suggestions[0]).toBe('کیفیت');

    const trans = engine.checkBlock('t2', 'میدریت زمان مهم است');
    expect(trans.find((i) => i.word === 'میدریت')?.suggestions).toContain('مدیریت');
  });

  test('masks URLs, emails, DOIs, code spans, citations, footnotes, and inline font markers', () => {
    const text =
      '{{font:btitr}}گزاشتم{{/font}} https://example.org/كتاب doi:10.1234/ABC.1 user@example.org `كتاب` [@ref_12] [^fn_34]';
    const issues = engine.checkBlock('m1', text);
    expect(issues).toHaveLength(1);
    expect(issues[0].word).toBe('گزاشتم');
    const fixed = applySpellFix(text, issues[0], 'گذاشتم');
    expect(fixed).toBe(
      '{{font:btitr}}گذاشتم{{/font}} https://example.org/كتاب doi:10.1234/ABC.1 user@example.org `كتاب` [@ref_12] [^fn_34]',
    );
    expect(engine.checkBlock('m1', fixed)).toHaveLength(0);
  });

  test('respects per-document ignoredWords list', () => {
    const without = engine.checkBlock('ig', 'حزور و گزاشتم');
    expect(without.length).toBe(2);
    const withIgnore = engine.checkBlock('ig', 'حزور و گزاشتم', { ignoredWords: ['حزور'] });
    expect(withIgnore.map((i) => i.word)).toEqual(['گزاشتم']);
  });

  test('masks proposal [[شکل N]] and [[جدول N]] placeholders and attaches blockLabel/context', () => {
    const text = 'در [[شکل 1]] داده‌ها گزاشتم و در [[جدول 2]] بررسی شد [^1].';
    const issues = engine.checkBlock('answer0', text, { blockLabel: 'بیان مسئله' });
    expect(issues).toHaveLength(1);
    expect(issues[0].word).toBe('گزاشتم');
    expect(issues[0].blockLabel).toBe('بیان مسئله');
    expect(issues[0].context).toContain('گزاشتم');
    expect(applySpellFix(text, issues[0], 'گذاشتم')).toBe(
      'در [[شکل 1]] داده‌ها گذاشتم و در [[جدول 2]] بررسی شد [^1].',
    );
  });

  test('applies unambiguous batch fixes in descending order and merges Arabic + half-space', () => {
    const text = 'کتاب را گزاشتم و میخام حزور پیدا کنم. اين كتاب ها کیفبت بالایی دارند و میدریت زمان مهم است.';
    const issues = engine.checkBlock('batch', text, { informalMode: true });
    // كتاب ها should be merged into a single halfspace suggestion with Persian ک
    const bookIssue = issues.find((i) => i.word === 'كتاب ها');
    expect(bookIssue?.kind).toBe('halfspace');
    expect(bookIssue?.suggestions).toEqual(['کتاب\u200cها']);
    expect(issues.find((i) => i.word === 'كتاب')).toBeUndefined();

    const batch = applyBatchSpellFixes(text, issues);
    expect(batch.applied).toBe(5);
    expect(batch.text).toBe(
      'کتاب را گذاشتم و میخام حزور پیدا کنم. این کتاب\u200cها کیفیت بالایی دارند و مدیریت زمان مهم است.',
    );
  });

  test('produces zero false positives on realistic Note, Article, Proposal, tanween & آ-verbs', () => {
    const note =
      'امروز صبح با آرامش نشستم و شروع کردم به نوشتن درباره تجربه‌های روزانه خودم. هدف من این است که ایده‌های تازه‌ای که به ذهنم می‌آید را با دقت و تمرکز بیشتری روی کاغذ بیاورم تا بعداً بتوانم آن‌ها را بهتر بررسی کنم و نتیجه بهتری بگیرم. من الان آماده نوشتن هستم و می‌خواهم بدون حواس‌پرتی ادامه بدهم.';
    const article =
      'در این پژوهش، چارچوب پیشنهادی برای بهبود دقت طبقه‌بندی متون فارسی ارائه شده است. نتایج آزمایش‌ها نشان می‌دهد که استفاده از نمایش‌های برداری سبک، کارایی سامانه را در مقیاس‌های بزرگ‌تر افزایش می‌دهد [@ref_1]. علاوه بر این، مقایسه انجام‌شده با روش‌های پیشین حاکی از کاهش چشمگیر خطای بازشناسی در شرایط واقعی است. به‌طور کلی، این رویکرد می‌تواند مبنای مناسبی برای مطالعات بعدی در حوزه پردازش زبان طبیعی باشد [^fn_1]. همچنین داده‌های گردآوری‌شده در جدول ۱ خلاصه شده‌اند و نمودار شکل ۲ روند تغییرات را نشان می‌دهد.';
    const proposal =
      'عنوان پژوهش: طراحی و پیاده‌سازی سامانه هوشمند پایش داده‌های محیطی با مصرف توان پایین. ضرورت انجام تحقیق: با توجه به افزایش روزافزون نیاز به پایش مستمر و دقیق پارامترهای محیطی، توسعه سامانه‌هایی با مصرف انرژی کمتر و دقت بالاتر اهمیت فراوانی یافته است. پیشینه تحقیق: بررسی مطالعات انجام‌شده در سال‌های اخیر نشان می‌دهد اغلب روش‌های ارائه‌شده نیازمند زیرساخت‌های پرهزینه بوده‌اند. روش‌شناسی: در گام نخست، داده‌های خام از [[شکل 1]] جمع‌آوری شده و پس از پیش‌پردازش در [[جدول 2]] تحلیل آماری می‌شوند [^1]. مسئله اصلی تحقیق حفظ پایداری سامانه در طولانی‌مدت است و راهکار پیشنهادی این چالش را برطرف کرده است.';
    const extras =
      'مثلاً واقعاً حتماً لطفاً معمولاً تقریباً اصلاً کاملاً احتمالاً قبلاً دقیقاً نسبتاً آشنایی زیبایی تنهایی توانایی راهنمایی دانشجویی پایایی پویایی خوانایی دانایی دارایی بالای بالایی.';

    expect(dict.words).not.toContain('بآلایی');
    expect(dict.words).toContain('بیاورم');
    expect(engine.checkBlock('note', note)).toEqual([]);
    expect(engine.checkBlock('article', article)).toEqual([]);
    expect(engine.checkBlock('proposal', proposal)).toEqual([]);
    expect(engine.checkBlock('extras', extras)).toEqual([]);
  });

  test('handles 5,000 words comfortably inside Worker budget', () => {
    const sample = 'این یک متن فارسی سالم برای بررسی سرعت غلط‌یاب محلی است. '.repeat(455);
    const t0 = performance.now();
    const res = engine.checkBlock('perf', sample);
    const elapsed = performance.now() - t0;
    expect(elapsed).toBeLessThan(1500);
    expect(res.length).toBeLessThanOrEqual(80);
  });
});
