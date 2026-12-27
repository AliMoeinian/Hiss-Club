import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs/promises';
const title = (p: Page) => p.getByPlaceholder('عنوان...');
const body = (p: Page) => p.locator('[contenteditable=true]').first();
async function enter(p: Page) {
  await p.goto('/');
  await p.locator('#start input').fill('تست');
  await p.locator('#start button').click();
  await expect(title(p)).toBeVisible();
}
async function create(p: Page, name: string) {
  await p.getByTitle('نوشته جدید', { exact: true }).first().click();
  await title(p).fill(name);
  await body(p).fill('سلام دنیا https://example.org/123');
  await expect(title(p)).toHaveValue(name);
  await expect(body(p)).toContainText('سلام دنیا');
}
async function drawer(p: Page) {
  await p.locator('button[title^="نوشته‌های من"]').click();
  await expect(p.getByRole('dialog')).toBeVisible();
}
test('write, polish, undo isolation, reload and private network', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (r) => {
    if (r.url().startsWith('http') && !r.url().startsWith('http://127.0.0.1:4178/'))
      requests.push(r.url());
  });
  await enter(page);
  await create(page, 'حساب 123');
  await page.locator('button[title^="اصلاح هوشمند"]').click();
  await expect(title(page)).toHaveValue('حساب ۱۲۳');
  await expect(body(page)).toContainText('https://example.org/123');
  await create(page, 'نوشته دوم');
  await expect(page.getByText('برگرداندن', { exact: true })).toHaveCount(0);
  await page.reload();
  await expect(title(page)).toHaveValue('نوشته دوم');
  await expect(body(page)).toContainText('سلام دنیا');
  expect(requests).toEqual([]);
});
test('archive to clean browser and docx', async ({ page, browser, baseURL }, info) => {
  await enter(page);
  await create(page, 'Archive');
  await page.locator('[title^="درج تصویر"]').click();
  await page.locator('input[type=file][accept*="image"]').setInputFiles('public/icon.png');
  await page.getByRole('dialog').locator('button').last().click();
  await expect(page.locator('#workspace img').first()).toBeVisible();
  await drawer(page);
  const pending = page.waitForEvent('download');
  await page.getByText('بکاپ JSON', { exact: true }).click();
  const download = await pending;
  const path = await download.path();
  const data = JSON.parse(await fs.readFile(path, 'utf8'));
  expect(data.images).toHaveLength(1);
  const fresh = await browser.newPage({ baseURL });
  await enter(fresh);
  await drawer(fresh);
  fresh.on('dialog', (dialog) => dialog.accept('1'));
  await fresh
    .locator('input[type=file][accept="application/json"]')
    .setInputFiles({ name: 'test.json', mimeType: 'application/json', buffer: await fs.readFile(path) });
  await expect(fresh.getByText('Archive', { exact: true }).first()).toBeVisible();
  await fresh.getByText('Archive', { exact: true }).first().click();
  await expect(fresh.locator('#workspace img').first()).toBeVisible();
  await fresh.locator('button[title^="خروجی Word"]').click();
  const exported = fresh.waitForEvent('download');
  await fresh.getByText('خروجی Word (.docx)').click();
  await (await exported).saveAs(info.outputPath('sample.docx'));
  await fresh.close();
});
test('reset survives reload and second tab', async ({ page, context }) => {
  await enter(page);
  const other = await context.newPage();
  await other.goto('/');
  await expect(title(other)).toBeVisible();
  await create(page, 'private');
  await page.locator('button[title^="حساب محلی"]').click();
  page.once('dialog', (d) => d.accept());
  await page.getByText(/بازنشانی کامل حساب/).click();
  await expect(page.locator('#start')).toBeVisible();
  await expect(other.locator('#start')).toBeVisible();
  await enter(page);
  await drawer(page);
  await expect(page.getByText('private', { exact: true })).toHaveCount(0);
});
test('public pages and small viewport', async ({ page }) => {
  for (const path of ['privacy', 'terms', 'contact', 'about', 'faq', 'help']) {
    const response = await page.goto('/' + path + '/');
    expect(await response!.text()).toContain('<h1');
  }
  await enter(page);
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 560 });
    await page.locator('button[title^="خروجی Word"]').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
});
test('PDF with actual print layout', async ({ page, browserName }, info) => {
  test.skip(browserName !== 'chromium');
  await enter(page);
  await page.evaluate(() => {
    window.print = () => (document.body.dataset.ready = 'yes');
  });
  await page.locator('button[title^="خروجی Word"]').click();
  await page.getByText('خروجی PDF (A4)').click();
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'yes');
  const pdf = await page.pdf({ path: info.outputPath('print.pdf'), preferCSSPageSize: true });
  expect(pdf.length).toBeGreaterThan(10000);
});

test('concurrent changes retained as independent copies', async ({ page, context }) => {
  await enter(page);
  const other = await context.newPage();
  await other.goto('/');
  await expect(title(other)).toBeVisible();
  await title(page).fill('First document');
  await title(other).fill('Second document');
  await page.waitForTimeout(3300);
  await page.reload();
  await drawer(page);
  await expect(page.getByText(/First document/).first()).toBeVisible();
  await expect(page.getByText(/Second document/).first()).toBeVisible();
});
test('invalid local data remains recoverable', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.setItem('hissclub_docs_v1', 'invalid'));
  await page.locator('#start input').fill('تست');
  await page.locator('#start button').click();
  await expect(page.getByText('دانلود داده خام')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('hissclub_docs_v1'))).toBe('invalid');
});
test('cancel and reject broken backup then safely replace', async ({ page }) => {
  await enter(page);
  await create(page, 'Original');
  await drawer(page);
  const file = page.locator('input[type=file][accept="application/json"]');
  const send = (data: unknown) =>
    file.setInputFiles({
      name: 'old.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(data)),
    });
  const d = {
    title: 'Imported',
    id: 'abc',
    content: 'new content',
    pinned: false,
    wordGoal: 500,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  const responses = ['dismiss', 'dismiss', '2', 'yes', 'yes'];
  let count = 0;
  page.on('dialog', async (dialog) => {
    const value = responses[count++];
    if (value === 'dismiss') await dialog.dismiss();
    else await dialog.accept(value);
  });
  await send([{}]);
  await expect.poll(() => count).toBe(1);
  await send([d]);
  await expect.poll(() => count).toBe(2);
  await expect(title(page)).toHaveValue('Original');
  await send([d]);
  await expect(title(page)).toHaveValue('Imported');
  await page.reload();
  await expect(title(page)).toHaveValue('Imported');
});
test('30 local pictures and duplicate doc survive archive round trip', async ({ page }) => {
  test.setTimeout(90000);
  await enter(page);
  await drawer(page);
  const stamp = new Date().toISOString();
  const png = await fs.readFile('public/icon.png', 'base64');
  const images = Array.from({ length: 30 }, (_, i) => ({
    id: 'img_' + i,
    name: 'photo.png',
    mime: 'image/png',
    width: 180,
    height: 180,
    dataUrl: 'data:image/png;base64,' + png,
    createdAt: stamp,
  }));
  const doc = {
    title: 'Illustrated',
    id: 'a',
    content: images.map((i) => '![sample](hiss-img:' + i.id + ')').join('\n\n'),
    pinned: false,
    wordGoal: 500,
    createdAt: stamp,
    updatedAt: stamp,
  };
  const settings = await page.evaluate(() => JSON.parse(localStorage.getItem('hissclub_settings_v1')!));
  const archive = {
    docs: [doc, { ...doc, id: 'b', title: 'Copy' }],
    images,
    settings,
    version: 2,
    createdAt: stamp,
  };
  page.on('dialog', (dialog) => dialog.accept('1'));
  await page.locator('input[type=file][accept="application/json"]').setInputFiles({
    name: 'archive.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(archive)),
  });
  await page.getByText('Illustrated', { exact: true }).first().click();
  await expect(page.locator('#workspace img')).toHaveCount(30);
  await drawer(page);
  const download = page.waitForEvent('download');
  await page.getByText('بکاپ JSON', { exact: true }).click();
  const data = JSON.parse(await fs.readFile(await (await download).path(), 'utf8'));
  expect(data.images).toHaveLength(30);
  expect(data.docs).toHaveLength(3);
  expect(data.docs[0].content).toEqual(data.docs[1].content);
  expect(data.images.map((i: any) => i.dataUrl)).toEqual(images.map((i) => i.dataUrl));
});

test('article, footnote, citation, table and polish survive navigation', async ({ page }) => {
  await enter(page);
  await create(page, 'پژوهش 123');
  await page.getByRole('button', { name: 'نوشتن مقاله' }).first().click();
  await body(page).click();
  await page.keyboard.press('End');
  await page.locator('[title^="درج پاورقی"]').click();
  await page.getByRole('dialog').locator('textarea').fill('Note 10.1234/ABC.1');
  await page.getByRole('dialog').locator('button[type=submit]').click();
  await expect(page.locator('[data-fn-id]')).toHaveCount(1);
  await body(page).click();
  await page.keyboard.press('Home');
  await page.locator('[title^="درج منبع"]').click();
  await page
    .getByPlaceholder('متن کامل منبع فارسی یا انگلیسی...')
    .fill('Author https://example.org/123');
  await page.getByRole('dialog').locator('button[type=submit]').click();
  await expect(page.locator('[data-ref-id]')).toHaveCount(1);
  await page.locator('[title^="درج جدول"]').click();
  await page.getByRole('dialog').locator('button').last().click();
  await expect(page.locator('table').first()).toBeVisible();
  await page.locator('button[title^="اصلاح هوشمند"]').click();
  await expect(title(page)).toHaveValue('پژوهش ۱۲۳');
  await page.reload();
  await expect(page.locator('[data-fn-id]')).toHaveCount(1);
  await expect(page.locator('[data-ref-id]')).toHaveCount(1);
  await expect(page.locator('table').first()).toBeVisible();
  await page.locator('button[title^="پیش‌نمایش"]').click();
  await expect(page.locator('.hiss-fn-ref')).toHaveCount(1);
  await expect(page.locator('.hiss-cite-ref')).toHaveCount(1);
  await expect(page.getByText('Author https://example.org/123', { exact: true })).toBeVisible();
});
test('save failure remains visible, retry and restore history', async ({ page }) => {
  await enter(page);
  await create(page, 'Draft 1');
  await expect(page.getByText('ذخیره شد ✓')).toBeVisible({ timeout: 7500 });
  await page.evaluate(() => {
    const db = IDBFactory.prototype;
    Object.defineProperty(window, 'restoreIDB', { value: db.open, configurable: true });
    Object.defineProperty(db, 'open', {
      configurable: true,
      value: () => {
        throw Error('storage unavailable');
      },
    });
  });
  await title(page).fill('Draft 2');
  await expect(page.getByRole('alert')).toContainText('ذخیره', { timeout: 8000 });
  await page.evaluate(() =>
    Object.defineProperty(IDBFactory.prototype, 'open', {
      value: Reflect.get(window, 'restoreIDB'),
      configurable: true,
      writable: true,
    }),
  );
  await page.getByText('تلاش مجدد').click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await drawer(page);
  page.once('dialog', (d) => d.accept('1'));
  await page.getByText(/بازیابی نسخه‌های قبلی/).click();
  await expect(page.getByText('بازیابی · Draft 1', { exact: true })).toBeVisible();
});
test('metadata and sitemap exclude personal and unpublished routes', async ({ request }) => {
  const unknown = await request.get('/p/sample');
  expect(unknown.status()).toBe(404);
  expect(unknown.headers()['x-robots-tag']).toContain('noindex');
  expect(unknown.headers()['content-security-policy']).toContain("frame-ancestors 'none'");
  const xml = await (await request.get('/sitemap.xml')).text();
  expect(xml).not.toContain('/p/');
  expect(xml).not.toContain('/welcome');
  expect(xml.match(/<loc>/g)).toHaveLength(8);
  for (const path of ['/', '/help/', '/proposal/', '/contact/', '/terms/', '/faq/', '/about/', '/privacy/']) {
    const html = await (await request.get(path)).text();
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).toContain('rel="canonical"');
    expect(html).toContain('og:image');
    expect(html).toContain('lang="fa"');
  }
});

test('long single paragraph remains unchanged in editor and backup', async ({ page }) => {
  test.setTimeout(90000);
  await page.goto('/');
  await page.evaluate(() => {
    const stamp = new Date().toISOString();
    const raw = 'مقاله '.repeat(50000).trim();
    localStorage.setItem(
      'hissclub_docs_v1',
      JSON.stringify([
        {
          id: 'large',
          content: raw,
          title: 'long',
          wordGoal: 500,
          updatedAt: stamp,
          createdAt: stamp,
          pinned: false,
        },
      ]),
    );
    localStorage.setItem('hissclub_profile_v1', JSON.stringify({ name: 'TEST', createdAt: stamp }));
  });
  await page.reload();
  await body(page).waitFor({ timeout: 30000 });
  expect(await body(page).textContent()).toBe('مقاله '.repeat(50000).trim());
  await body(page).focus();
  await page.keyboard.insertText('آغاز ');
  await drawer(page);
  const pending = page.waitForEvent('download');
  await page.getByText('بکاپ JSON', { exact: true }).click();
  const archive = JSON.parse(await fs.readFile(await (await pending).path(), 'utf8'));
  expect(archive.docs[0].content.replace('آغاز ', '') === 'مقاله '.repeat(50000).trim()).toBeTruthy();
  expect(archive.docs[0].content).toContain('آغاز');
  await page.keyboard.press('Escape');
  await page.locator('button[title^="پیش‌نمایش"]').click();
  await expect(page.locator('.quiet-prose .long-run').first()).toBeVisible();
  expect(await page.locator('.quiet-prose p').first().textContent()).toBe(archive.docs[0].content);
});

test('inline font selection persists across reload and preview', async ({ page }) => {
  await enter(page);
  await create(page, 'Font Test');
  await body(page).click();
  await page.evaluate(() => {
    const el = document.querySelector('[contenteditable=true]')!;
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const node = walker.nextNode()!;
    const range = document.createRange();
    range.setStart(node, 0);
    range.setEnd(node, 4); // "سلام"
    const sel = window.getSelection()!;
    sel.removeAllRanges();
    sel.addRange(range);
    document.dispatchEvent(new Event('selectionchange'));
  });
  await page.locator('button[title="تغییر فونت متن انتخاب‌شده"]').click();
  await page.getByRole('menuitem', { name: /B Titr/ }).click();
  await expect(page.locator('[data-font-id="btitr"]').first()).toContainText('سلام');
  await expect(page.getByText('ذخیره شد ✓')).toBeVisible({ timeout: 7500 });
  await page.reload();
  await expect(page.locator('[data-font-id="btitr"]').first()).toContainText('سلام');
  await page.locator('button[title^="پیش‌نمایش"]').click();
  await expect(page.locator('.quiet-prose .hiss-font-span').first()).toContainText('سلام');
});

test('A07 structural delete undo and A08 local export badge', async ({ page }) => {
  await enter(page);
  await create(page, 'UndoDoc');
  await page.locator('[title^="درج جدول"]').click();
  await page.getByRole('dialog').locator('button').last().click();
  await expect(page.locator('table').first()).toBeVisible();
  await page.locator('button[title="حذف جدول"]').first().click();
  await expect(page.locator('table')).toHaveCount(0);
  await page.getByText('برگرداندن', { exact: true }).click();
  await expect(page.locator('table').first()).toBeVisible();

  await page.locator('button[title^="خروجی Word"]').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('وضعیت: محلی');
  await expect(dialog).toContainText('UndoDoc');
});

test('sentence focus mode applies inline font to active sentence without manual selection', async ({ page }) => {
  await enter(page);
  await create(page, 'Sentence Focus Font');
  await body(page).click();
  await page.keyboard.press('Control+a');
  await page.keyboard.insertText('جمله اول ثابت است. جمله دوم فعال می‌شود.');
  // Switch focus mode off -> paragraph -> sentence
  await page.locator('button[title="حالت سکون (Ctrl+Shift+F)"]').click();
  await page.locator('button[title="حالت سکون (Ctrl+Shift+F)"]').click();
  // Place collapsed caret inside the second sentence
  await page.evaluate(() => {
    const el = document.querySelector('[contenteditable=true]')!;
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const node = walker.nextNode()!;
    const idx = node.textContent!.indexOf('فعال');
    const range = document.createRange();
    range.setStart(node, idx);
    range.collapse(true);
    const sel = window.getSelection()!;
    sel.removeAllRanges();
    sel.addRange(range);
    document.dispatchEvent(new Event('selectionchange'));
  });
  await page.locator('button[title="تغییر فونت متن انتخاب‌شده"]').click();
  await page.getByRole('menuitem', { name: /B Zar/ }).click();
  await expect(page.locator('[data-font-id="bzar"]').first()).toContainText('جمله دوم فعال می‌شود.');
  await expect(page.locator('[data-font-id="bzar"]').first()).not.toContainText('جمله اول');
});
