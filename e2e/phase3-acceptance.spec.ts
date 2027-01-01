import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

test('S01 zero external requests across full local authoring flow', async ({ page }) => {
  const external: string[] = [];
  page.on('request', (req) => {
    const u = req.url();
    if (u.startsWith('http') && !u.startsWith('http://127.0.0.1:4178/')) external.push(u);
  });
  await page.goto('/');
  await page.locator('#start input').fill('امنیت');
  await page.locator('#start button').click();
  await page.getByPlaceholder('عنوان...').fill('تست شبکه');
  const ed = page.locator('[contenteditable=true]').first();
  await ed.click();
  await page.keyboard.insertText('<img src="https://evil.example/pixel.png" onerror="window.__xss=1"> متن سالم');
  await page.locator('button[title^="اصلاح هوشمند"]').click();
  await page.locator('button[title^="پیش‌نمایش"]').click();
  await expect(page.locator('.quiet-prose')).toContainText('متن سالم');
  expect(await page.evaluate(() => Reflect.get(window, '__xss'))).toBeUndefined();
  expect(external).toEqual([]);
});

test('S02 security headers file includes CSP and clickjacking protections', async () => {
  const headers = await readFile('public/_headers', 'utf8');
  for (const required of [
    "Content-Security-Policy:",
    "default-src 'self'",
    "frame-ancestors 'none'",
    "object-src 'none'",
    'X-Content-Type-Options: nosniff',
    'Referrer-Policy: no-referrer',
    'Permissions-Policy:',
    'X-Frame-Options: DENY',
    'Cross-Origin-Opener-Policy: same-origin',
    'Cross-Origin-Resource-Policy: same-origin',
    'X-Permitted-Cross-Domain-Policies: none',
    'X-Robots-Tag: noindex, nofollow',
  ]) {
    expect(headers).toContain(required);
  }
});

test('C02 dialog focus trap, Escape focus return, 200% zoom reflow, and reduced motion', async ({ browser }) => {
  const ctx = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 640, height: 380 } });
  const page = await ctx.newPage();
  await page.goto('/');
  await page.locator('#start input').fill('دسترس‌پذیری');
  await page.locator('#start button').click();
  await expect(page.getByPlaceholder('عنوان...')).toBeVisible();

  // Reduced motion bypasses curtain instantly and 200% zoom equivalent (640x380) has zero overflow
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);

  // Open settings dialog via keyboard -> focus trapped inside -> Escape restores focus to trigger
  const trigger = page.locator('button[title*="تنظیمات"]').first();
  await trigger.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Tab');
    expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await ctx.close();
});

test('SEO01 & SEO02 public pages render without JS, /welcome noindex, 404 real status, and valid JSON-LD', async ({ browser }) => {
  const ctx = await browser.newContext({ javaScriptEnabled: false });
  const page = await ctx.newPage();
  for (const path of ['/', '/help/', '/proposal/', '/contact/', '/terms/', '/faq/', '/about/', '/privacy/']) {
    const res = await page.goto('http://127.0.0.1:4178' + path);
    expect(res?.status()).toBe(200);
    expect(await page.locator('h1').count()).toBe(1);
    expect(await page.locator('link[rel="canonical"]').count()).toBe(1);
    expect(await page.locator('meta[name="robots"]').getAttribute('content')).toBe('index,follow');
    if (path === '/') {
      const ld = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent())!);
      expect(ld['@type']).toBe('WebApplication');
      expect(ld.aggregateRating).toBeUndefined();
    }
  }
  await page.goto('http://127.0.0.1:4178/welcome/');
  expect(await page.locator('meta[name="robots"]').getAttribute('content')).toBe('noindex,follow');
  const missing = await page.goto('http://127.0.0.1:4178/unknown-page-404-check');
  expect(missing?.status()).toBe(404);
  await ctx.close();
});
