import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const pages = JSON.parse(readFileSync('src/publicPages.json', 'utf8'));
const site = new URL(process.env.SITE_URL || 'https://hissclub.ir').origin;
const shell = readFileSync('dist/index.html', 'utf8');
const nav = Object.entries(pages)
  .map(([slug, [name]]) => '<a href="/' + slug + '/">' + name + '</a>')
  .join(' · ');
const links = [];
function render(path, title, description, body, robots = 'index,follow') {
  const url = site + '/' + path;
  if (robots.startsWith('index')) links.push(url);
  let html = shell
    .replace(/<title>[^<]*<\/title>/, '<title>' + title + '</title>')
    .replace(/<meta\s+name="description"[^>]*>/, '')
    .replace(
      '</head>',
      [
        '<meta name="description" content="' + description + '">',
        '<meta name="robots" content="' + robots + '">',
        robots.startsWith('index') ? '<link rel="canonical" href="' + url + '">' : '',
        '<meta property="og:title" content="' + title + '">',
        '<meta property="og:description" content="' + description + '">',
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
    html = html.replace(
      '<div id="root"></div>',
      '<div id="root"><main style="max-width:42rem;margin:4rem auto;padding:1rem;line-height:2.3"><h1 style="font-size:1.8rem">' +
        title +
        '</h1>' +
        body +
        '<hr><nav><a href="/">شروع نوشتن</a> · ' +
        nav +
        '</nav></main></div>',
    );
    if (path) html = html.replace(/<script type="module"[^>]*><\/script>/g, '');
  }
  mkdirSync('dist/' + path, { recursive: true });
  writeFileSync('dist/' + (path === '404/' ? '404.html' : path + 'index.html'), html);
}
const title = 'هیس‌کلاب | ویرایشگر متن و مقاله فارسی بدون ثبت‌نام';
const intro = 'از یادداشت روزانه تا مقاله علمی، فارسی بنویس. نوشته‌ها در مرورگر خودت ذخیره می‌شوند.';
render(
  '',
  title,
  intro,
  '<p>' + intro + '</p><p>اصلاح نیم‌فاصله، درج منابع و پاورقی، جدول علمی و خروجی Word و PDF.</p>',
);
render('welcome/', title, intro, '', 'noindex,follow');
for (const [slug, [name, ...lines]] of Object.entries(pages)) {
  const body = lines.map((t) => '<p style="margin:1rem 0">' + t + '</p>').join('');
  render(
    slug + '/',
    name + ' | هیس‌کلاب',
    lines[0],
    body +
      (slug === 'contact'
        ? '<a href="https://alimoeinian.top" rel="noreferrer">alimoeinian.top</a>'
        : ''),
  );
}
render('404/', 'صفحه پیدا نشد', 'هیس‌کلاب', '<p>این صفحه در دسترس نیست.</p>', 'noindex,nofollow');
writeFileSync(
  'dist/sitemap.xml',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
    links.map((l) => '<url><loc>' + l + '</loc></url>').join('') +
    '</urlset>',
);
writeFileSync('dist/robots.txt', 'User-agent: *\nAllow: /\nSitemap: ' + site + '/sitemap.xml\n');
