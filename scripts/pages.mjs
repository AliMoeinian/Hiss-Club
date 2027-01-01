import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const pages = JSON.parse(readFileSync('src/publicPages.json', 'utf8'));
const site = new URL(process.env.SITE_URL || 'https://hissclub.ir').origin;
const shell = readFileSync('dist/index.html', 'utf8');

const NAV_LABELS = {
  help: 'راهنما',
  proposal: 'راهنمای پروپوزال',
  privacy: 'حریم خصوصی',
  terms: 'شرایط استفاده',
  contact: 'تماس',
  about: 'درباره ما',
  faq: 'پرسش‌های متداول',
};

const toFaDigits = (n) => String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
const esc = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const navPills = (activeSlug) =>
  Object.keys(pages)
    .map(
      (slug) =>
        '<a class="hiss-doc-pill" href="/' +
        slug +
        '/"' +
        (slug === activeSlug ? ' aria-current="page"' : '') +
        '>' +
        esc(NAV_LABELS[slug] || pages[slug][0]) +
        '</a>',
    )
    .join('');

function renderDocBody(slug, heading, lines, extra = '') {
  let contentHtml = '';
  if (slug === 'faq') {
    contentHtml =
      '<div class="hiss-doc-faq-list">' +
      lines
        .map((line) => {
          const idx = line.indexOf('؟');
          if (idx > 0) {
            const q = line.slice(0, idx + 1).trim();
            const a = line.slice(idx + 1).trim();
            return (
              '<article class="hiss-doc-faq">' +
              '<h2 class="hiss-doc-faq-q">' +
              esc(q) +
              '</h2>' +
              '<p class="hiss-doc-faq-a">' +
              esc(a) +
              '</p>' +
              '</article>'
            );
          }
          return '<article class="hiss-doc-faq"><p class="hiss-doc-faq-a">' + esc(line) + '</p></article>';
        })
        .join('') +
      '</div>';
  } else if (slug === 'help' || slug === 'proposal') {
    contentHtml =
      '<div class="hiss-doc-prose">' +
      lines
        .map(
          (line, i) =>
            '<div class="hiss-doc-step">' +
            '<span class="hiss-doc-step-num" aria-hidden="true">' +
            toFaDigits(i + 1) +
            '</span>' +
            '<p class="hiss-doc-step-text">' +
            esc(line) +
            '</p>' +
            '</div>',
        )
        .join('') +
      '</div>';
  } else {
    contentHtml =
      '<div class="hiss-doc-prose">' +
      lines.map((line) => '<p class="hiss-doc-para">' + esc(line) + '</p>').join('') +
      '</div>';
  }

  const eyebrow = NAV_LABELS[slug] || (slug === '404' ? 'خطای ۴۰۴' : 'هیس‌کلاب');
  return (
    '<div class="hiss-doc-page paper-grain" dir="rtl">' +
    '<header class="hiss-doc-header">' +
    '<a class="hiss-doc-brand" href="/">' +
    '<span class="hiss-doc-brand-mark">هیس<span>!</span></span>' +
    '<span class="hiss-doc-brand-tag">در سکوت بنویس</span>' +
    '</a>' +
    '<a class="hiss-doc-back-btn" href="/">بازگشت به هیس!</a>' +
    '</header>' +
    '<main class="hiss-doc-main">' +
    '<section class="hiss-doc-card">' +
    '<span class="hiss-doc-eyebrow">' +
    esc(eyebrow) +
    '</span>' +
    '<h1 class="hiss-doc-title">' +
    esc(heading) +
    '</h1>' +
    contentHtml +
    extra +
    '</section>' +
    '<nav class="hiss-doc-nav" aria-label="صفحه‌های راهنما">' +
    navPills(slug) +
    '</nav>' +
    '</main>' +
    '<footer class="hiss-doc-footer">' +
    'ساخته‌شده با عشق برای همه کسانی که دوست دارن بنویسند. · ' +
    '<a href="https://alimoeinian.top" target="_blank" rel="noopener noreferrer">alimoeinian.top</a>' +
    '</footer>' +
    '</div>'
  );
}

const links = [];
function render(path, title, description, body, robots = 'index,follow') {
  const url = site + '/' + path;
  if (robots.startsWith('index')) links.push(url);
  let html = shell
    .replace(/<title>[^<]*<\/title>/, '<title>' + esc(title) + '</title>')
    .replace(/<meta\s+name="description"[^>]*>/, '')
    .replace(
      '</head>',
      [
        '<meta name="description" content="' + esc(description) + '">',
        '<meta name="robots" content="' + robots + '">',
        robots.startsWith('index') ? '<link rel="canonical" href="' + url + '">' : '',
        '<meta property="og:title" content="' + esc(title) + '">',
        '<meta property="og:description" content="' + esc(description) + '">',
        '<meta property="og:locale" content="fa_IR">',
        '<meta property="og:type" content="website">',
        '<meta property="og:url" content="' + url + '">',
        '<meta property="og:image" content="' + site + '/cover.png">',
        '<meta name="twitter:card" content="summary_large_image">',
        !path
          ? '<script type="application/ld+json">' +
            JSON.stringify({
              '@context': 'https://schema.org',
              '@type': 'WebApplication',
              name: 'هیس‌کلاب',
              url,
              inLanguage: 'fa',
              applicationCategory: 'ProductivityApplication',
              operatingSystem: 'Web',
            }) +
            '</script>'
          : '',
        '</head>',
      ].join('\n'),
    );
  if (body) {
    // On the SPA root (`/`), keep the plain-HTML fallback inside <noscript> so users with JS
    // never see a flash of unstyled text before React + QuietCurtain mount, while non-JS crawlers still see <h1>.
    html = html.replace(
      '<div id="root"></div>',
      path ? '<div id="root">' + body + '</div>' : '<div id="root"></div><noscript>' + body + '</noscript>',
    );
    if (path) html = html.replace(/<script type="module"[^>]*><\/script>/g, '');
  }
  mkdirSync('dist/' + path, { recursive: true });
  writeFileSync('dist/' + (path === '404/' ? '404.html' : path + 'index.html'), html);
}

const title = 'هیس‌کلاب | ویرایشگر متن و مقاله فارسی بدون ثبت‌نام';
const intro = 'از یادداشت روزانه تا مقاله علمی، فارسی بنویس. نوشته‌ها در مرورگر خودت ذخیره می‌شوند.';
const navPlain = Object.entries(pages)
  .map(([slug, [name]]) => '<a href="/' + slug + '/">' + esc(name) + '</a>')
  .join(' · ');
render(
  '',
  title,
  intro,
  '<main style="max-width:42rem;margin:4rem auto;padding:1rem;line-height:2.3"><h1 style="font-size:1.8rem">' +
    esc(title) +
    '</h1><p>' +
    esc(intro) +
    '</p><p>اصلاح نیم‌فاصله، درج منابع و پاورقی، جدول علمی و خروجی Word و PDF.</p><hr><nav><a href="/">شروع نوشتن</a> · ' +
    navPlain +
    '</nav></main>',
);
render('welcome/', title, intro, '', 'noindex,follow');

for (const [slug, [name, ...lines]] of Object.entries(pages)) {
  const extra =
    slug === 'contact'
      ? '<div class="hiss-doc-cta-wrap"><a class="hiss-doc-cta" href="https://alimoeinian.top" target="_blank" rel="noopener noreferrer">alimoeinian.top ↗</a></div>'
      : '';
  render(slug + '/', name + ' | هیس‌کلاب', lines[0], renderDocBody(slug, name, lines, extra));
}

render(
  '404/',
  'صفحه پیدا نشد | هیس‌کلاب',
  'هیس‌کلاب',
  renderDocBody(
    '404',
    'صفحه پیدا نشد',
    ['نشانی واردشده در دسترس نیست یا جابه‌جا شده است. می‌توانید به صفحه اصلی هیس‌کلاب برگردید.'],
    '<div class="hiss-doc-cta-wrap"><a class="hiss-doc-back-btn" href="/">رفتن به صفحه اصلی</a></div>',
  ),
  'noindex,nofollow',
);

writeFileSync(
  'dist/sitemap.xml',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
    links.map((l) => '<url><loc>' + l + '</loc></url>').join('') +
    '</urlset>',
);
writeFileSync('dist/robots.txt', 'User-agent: *\nAllow: /\nSitemap: ' + site + '/sitemap.xml\n');
