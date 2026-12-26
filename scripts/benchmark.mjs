import { chromium } from 'playwright';
import { preview } from 'vite';
import { performance } from 'node:perf_hooks';

const server = await preview({ preview: { host: '127.0.0.1', port: 4183, strictPort: true } });
const browser = await chromium.launch();
try {
  const url = 'http://127.0.0.1:4183/';
  for (const size of (process.env.SIZES || '500,5000,15000,50000,100000').split(',').map(Number)) {
    const context = await browser.newContext();
    const page = await context.newPage();
    page.setDefaultTimeout(90000);
    await page.goto(url);
    await page.evaluate(
      ({ size, single }) => {
        const now = new Date().toISOString();
        const paragraphs = Array.from({ length: size / 250 }, () => 'مقاله '.repeat(250).trim());
        const content = paragraphs.join(single ? ' ' : '\n\n');
        const d = {
          id: 'a',
          title: 'test',
          content,
          wordGoal: 500,
          pinned: false,
          createdAt: now,
          updatedAt: now,
        };
        localStorage.setItem('hissclub_docs_v1', JSON.stringify([d]));
        localStorage.setItem('hissclub_profile_v1', JSON.stringify({ name: 'test', createdAt: now }));
      },
      { size, single: !!process.env.SINGLE_BLOCK },
    );
    const t = performance.now();
    await page.reload();
    const el = page.locator('[contenteditable=true]').first();
    await el.waitFor();
    const loaded = performance.now();
    await el.focus();
    await page.keyboard.press('End');
    await page.keyboard.insertText('نمونه');
    await page.waitForFunction(() =>
      document.querySelector('[contenteditable=true]').innerText.includes('نمونه'),
    );
    const typed = performance.now();
    await page.getByText('ذخیره شد ✓').waitFor();
    const saved = performance.now();
    await page.locator('[title^="اصلاح هوشمند"]').click();
    const polished = performance.now();
    await page.locator('[title^="پیش‌نمایش"]').click();
    await page.locator('.quiet-prose').waitFor();
    const visible = performance.now();
    await page.locator('[title^="خروجی Word"]').click();
    const pending = page.waitForEvent('download');
    await page.getByText('خروجی Word (.docx)').click();
    await pending;
    const end = performance.now();
    const heapMiB = await page.evaluate(() => Math.round(performance.memory.usedJSHeapSize / 1048576));
    console.log(
      JSON.stringify({
        size,
        heapMiB,
        open: Math.round(loaded - t),
        insert: Math.round(typed - loaded),
        save: Math.round(saved - typed),
        polish: Math.round(polished - saved),
        preview: Math.round(visible - polished),
        word: Math.round(end - visible),
      }),
    );
    await context.close();
  }
} finally {
  await browser.close();
  server.httpServer.close();
}
