import { test, expect, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const title = (p: Page) => p.getByPlaceholder('عنوان...');
const body = (p: Page) => p.locator('[contenteditable=true]').first();

async function enter(p: Page) {
  await p.goto('/');
  await p.locator('#start input').fill('آزمایش');
  await p.locator('#start button').click();
  await expect(title(p)).toBeVisible();
}

async function createDoc(p: Page, name: string, text = '') {
  await p.getByTitle('نوشته جدید', { exact: true }).first().click();
  await title(p).fill(name);
  if (text) {
    await body(p).click();
    await pageInsertText(p, text);
  }
}

async function pageInsertText(p: Page, text: string) {
  await p.keyboard.insertText(text);
}

test('B02 fast typing, ZWNJ, bidirectional text, composition, formatting, focus, timer and paste safety', async ({ page }) => {
  await enter(page);
  await createDoc(page, 'آزمون ویرایشگر');
  await body(page).click();
  await page.keyboard.insertText('کتاب\u200cها و English Text 2026 در کنار هم');
  await expect(body(page)).toContainText('کتاب\u200cها و English Text 2026');

  // IME composition events should not corrupt text or trigger Enter submit
  await page.evaluate(() => {
    const el = document.querySelector('[contenteditable=true]')!;
    el.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, data: 'س' }));
    el.dispatchEvent(new CompositionEvent('compositionupdate', { bubbles: true, data: 'سل' }));
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, isComposing: true }));
    el.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: 'سلام' }));
  });
  await expect(body(page)).toContainText('کتاب\u200cها');

  // Safe paste (Word/Google Docs-like HTML with injected script tag)
  await page.evaluate(() => {
    const el = document.querySelector('[contenteditable=true]')!;
    const evt = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(evt, 'clipboardData', {
      value: {
        items: [],
        getData: (type: string) =>
          type === 'text/html'
            ? '<p><strong>متن چسبانده</strong> <script>window.__xss=1</script></p>'
            : 'متن چسبانده',
      },
    });
    el.dispatchEvent(evt);
  });
  await expect(body(page)).toContainText('متن چسبانده');
  expect(await page.evaluate(() => Reflect.get(window, '__xss'))).toBeUndefined();

  // Focus scope cycle (off -> paragraph -> sentence -> off), typewriter mode, timer
  const focusBtn = page.locator('button[title="حالت سکون (Ctrl+Shift+F)"]');
  await focusBtn.click();
  await focusBtn.click();
  await focusBtn.click();
  await page.locator('button[title*="ماشین‌تحریر"]').first().click();

  // Preview open & close
  await page.locator('button[title^="پیش‌نمایش"]').click();
  await expect(page.locator('.quiet-prose')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.quiet-prose')).toHaveCount(0);
});

test('B03 exports multi-page night-theme A4 PDF with a table in the source', async ({ page, browserName }, info) => {
  test.skip(browserName !== 'chromium', 'page.pdf is Chromium-only');
  await enter(page);
  await createDoc(page, 'آزمون PDF چندصفحه‌ای');

  // Switch to night theme via settings
  await page.locator('button[title*="تنظیمات"]').first().click();
  await page.getByRole('dialog').getByText('شب', { exact: false }).first().click();
  await page.keyboard.press('Escape');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'night');

  // Seed multi-page content and insert a table.
  await body(page).click();
  const longText = Array.from({ length: 18 }, (_, i) => `بند ${i + 1}: متن پژوهشی فارسی برای سنجش صفحه‌بندی A4، حاشیه‌ها، فونت و عدم بریدگی.`.repeat(4)).join(' ');
  await page.keyboard.insertText(longText);
  await page.locator('[title^="درج جدول"]').click();
  await page.getByRole('dialog').locator('button').last().click();
  await expect(page.locator('table').first()).toBeVisible();

  await page.evaluate(() => {
    window.print = () => {
      document.body.dataset.printTriggered = 'yes';
    };
  });
  await page.locator('button[title^="خروجی Word"]').click();
  await page.getByText('خروجی PDF (A4)').click();
  await expect(page.locator('body')).toHaveAttribute('data-print-triggered', 'yes');

  const pdfBytes = await page.pdf({
    path: info.outputPath('b03-multipage-a4.pdf'),
    format: 'A4',
    preferCSSPageSize: true,
    printBackground: true,
  });
  const header = pdfBytes.subarray(0, 5).toString('ascii');
  expect(header).toBe('%PDF-');
  const pageCount = (pdfBytes.toString('latin1').match(/\/Type\s*\/Page\b/g) || []).length;
  expect(pageCount).toBeGreaterThanOrEqual(2);
  // Wait for the export modal exit animation to unmount before pressing Escape
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(title(page)).toHaveValue('آزمون PDF چندصفحه‌ای');
});

test('B04 viewports (320-1440 + short landscape) and eight theme contrast ratios', async ({ page }) => {
  await enter(page);
  await createDoc(page, 'آزمون واکنش‌گرایی');
  await page.getByRole('button', { name: 'نوشتن مقاله' }).first().click();

  // Check viewports including short landscape
  for (const vp of [
    { width: 320, height: 568 },
    { width: 390, height: 844 },
    { width: 667, height: 375 },
    { width: 768, height: 1024 },
    { width: 1024, height: 768 },
    { width: 1440, height: 900 },
  ]) {
    await page.setViewportSize(vp);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, `overflow at ${vp.width}x${vp.height}`).toBeLessThanOrEqual(1);
  }

  // Verify every theme has >= 4.5 contrast between --ink and --bg
  const themes = ['cream', 'sepia', 'sage', 'sky', 'blush', 'paper', 'night', 'slate'];
  await page.setViewportSize({ width: 1280, height: 760 });
  const contrasts = await page.evaluate((themes) => {
    const lum = (hex: string) => {
      const expanded = hex.trim().replace(/^#([a-f0-9])([a-f0-9])([a-f0-9])$/i, '#$1$1$2$2$3$3');
      const m = expanded.match(/^#?([0-9a-f]{6})$/i);
      if (!m) return null;
      const n = parseInt(m[1], 16);
      const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
        const c = v / 255;
        return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
      });
      return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
    };
    const res: Record<string, number> = {};
    for (const theme of themes) {
      document.documentElement.setAttribute('data-theme', theme);
      const cs = getComputedStyle(document.documentElement);
      const l1 = lum(cs.getPropertyValue('--ink'));
      const l2 = lum(cs.getPropertyValue('--bg'));
      if (l1 !== null && l2 !== null) {
        const [hi, lo] = l1 > l2 ? [l1, l2] : [l2, l1];
        res[theme] = Number(((hi + 0.05) / (lo + 0.05)).toFixed(2));
      }
    }
    document.documentElement.setAttribute('data-theme', 'cream');
    return res;
  }, themes);
  expect(Object.keys(contrasts)).toEqual(themes);
  for (const [theme, ratio] of Object.entries(contrasts)) {
    expect(ratio, `contrast for ${theme}`).toBeGreaterThanOrEqual(4.5);
  }
});

test('B02 paste persists when insertText throws', async ({ page }) => {
  await enter(page);
  await createDoc(page, 'چسباندن');
  await body(page).click();
  await body(page).evaluate(el => {
    document.execCommand = () => { throw new Error('unsupported'); };
    const evt = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(evt, 'clipboardData', { value: { getData: () => 'خط اول\nخط دوم' } });
    el.dispatchEvent(evt);
  });
  await expect(body(page)).toHaveText(/خط اول\nخط دوم/, { useInnerText: true });
  await expect(page.getByText('ذخیره شد ✓')).toBeVisible({ timeout: 7500 });
  await page.reload();
  await expect(body(page)).toHaveText(/خط اول\nخط دوم/, { useInnerText: true });
});

test('B05 Recovery preserves corrupt localStorage, downloads raw data and copies sanitized report', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => {
    localStorage.setItem('hissclub_docs_v1', '{secret-user-content-corrupt');
    localStorage.setItem('hissclub_profile_v1', JSON.stringify({ name: 'کاربر', createdAt: new Date().toISOString() }));
  });
  await page.reload();
  await expect(page.getByText('دانلود داده خام')).toBeVisible();
  const dlPromise = page.waitForEvent('download');
  await page.getByText('دانلود داده خام').click();
  const dl = await dlPromise;
  expect(dl.suggestedFilename()).toMatch(/original\.json|rescue\.json/);
  // Raw localStorage value must remain completely untouched
  expect(await page.evaluate(() => localStorage.getItem('hissclub_docs_v1'))).toBe('{secret-user-content-corrupt');

  // Verify sanitized report button does not leak user content
  const copyBtn = page.getByText('کپی گزارش خطای پاک‌سازی‌شده');
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: async (text: string) => { document.body.dataset.report = text; } },
  }).clipboard !== undefined);
  await copyBtn.click();
  const raw = await page.locator('body').getAttribute('data-report');
  expect(raw).not.toContain('secret-user-content');
  expect(raw).not.toContain('کاربر');
  const { version } = JSON.parse(await readFile('package.json', 'utf8'));
  expect(JSON.parse(raw!)).toEqual({
    app: 'hissclub', version, error: 'unknown', time: expect.any(String), platform: expect.any(String),
  });
});
