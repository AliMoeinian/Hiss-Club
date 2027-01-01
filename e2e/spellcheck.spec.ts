import { test, expect } from '@playwright/test';

test('landing SpellcheckDemo is interactive and fetches zero /spell/ assets', async ({ page }) => {
  const spellRequests: string[] = [];
  page.on('request', (req) => {
    if (req.url().includes('/spell/')) spellRequests.push(req.url());
  });

  await page.goto('/');
  const heading = page.getByText('غلط‌یاب هوشمند محلی', { exact: true });
  await heading.scrollIntoViewIfNeeded();
  await expect(heading).toBeVisible();
  await expect(page.getByText('کاملاً آفلاین')).toBeVisible();
  await expect(page.getByText(/متن، مقاله و پروپوزال/)).toBeVisible();

  // Informal toggle hides/shows underline on میخام
  const demoCard = heading.locator('xpath=ancestor::div[contains(@class,"rounded-3xl")][1]');
  const mikhamSpan = demoCard.locator('span', { hasText: /^میخام$/ });
  await expect(mikhamSpan).toHaveClass(/hiss-spell-demo-informal/);
  await demoCard.getByLabel('تشخیص محاوره').uncheck();
  await expect(mikhamSpan).not.toHaveClass(/hiss-spell-demo-informal/);
  await demoCard.getByLabel('تشخیص محاوره').check();

  // Fix all & reset sample
  await demoCard.getByRole('button', { name: 'اصلاح همه' }).click();
  await expect(demoCard).toContainText('گذاشتم');
  await expect(demoCard).toContainText('می‌خواهم');
  await expect(demoCard).toContainText('حضور');
  await expect(demoCard).toContainText('کتاب‌ها');
  await demoCard.getByRole('button', { name: 'بازنشانی نمونه' }).click();
  await expect(demoCard).toContainText('گزاشتم');

  await page.waitForTimeout(200);
  expect(spellRequests).toEqual([]);
});

test('spellcheck highlights a typo after a line break and clears stale results on edit', async ({ page }) => {
  await page.goto('/');
  await page.locator('#start input').fill('آزمایش');
  await page.locator('#start button').click();
  await page.getByTitle('نوشته جدید', { exact: true }).first().click();
  const ed = page.locator('[contenteditable=true]').first();
  await ed.click();
  await page.keyboard.insertText('کتاب\nگزاشتم');
  await expect(ed).toHaveText(/کتاب\nگزاشتم/, { useInnerText: true });
  await page.keyboard.press('Control+Shift+S');
  const panel = page.getByRole('dialog', { name: 'غلط‌یاب هوشمند محلی' });
  await panel.getByLabel('فعال‌سازی غلط‌یاب زنده').check();
  await expect(panel).toContainText('گزاشتم');
  if (await page.evaluate(() => Boolean(CSS.highlights))) {
    await expect.poll(() => page.evaluate(() =>
      Array.from(CSS.highlights.get('hiss-spell-error') ?? [], range => range.toString()),
    )).toContain('گزاشتم');
  }
  await panel.getByRole('button', { name: 'گذاشتم', exact: true }).click();
  await expect(ed).toContainText('گذاشتم');
  await expect(panel).not.toContainText('گزاشتم');
  await expect(page.getByText('ذخیره شد ✓')).toBeVisible({ timeout: 7500 });
  await page.reload();
  await expect(ed).toHaveText(/کتاب\nگذاشتم/, { useInnerText: true });
});

test('v0.7.0 spellcheck works in Note mode: lazy-load, title check, batch fix, Undo, ignore chip & night theme', async ({ page }) => {
  const spellRequests: string[] = [];
  const external: string[] = [];
  page.on('request', (req) => {
    const u = req.url();
    if (u.includes('/spell/')) spellRequests.push(u);
    if (u.startsWith('http') && !u.startsWith('http://127.0.0.1:4178/')) external.push(u);
  });

  await page.goto('/');
  await page.locator('#start input').fill('آزمایش');
  await page.locator('#start button').click();
  await expect(page.getByPlaceholder('عنوان...')).toBeVisible();

  // Zero spell assets fetched while spellcheck is OFF (default)
  await page.waitForTimeout(300);
  expect(spellRequests).toEqual([]);

  // Create clean doc with title typo + body spelling, unseen homophone, half-space, Arabic, and informal words
  await page.getByTitle('نوشته جدید', { exact: true }).first().click();
  const titleInput = page.getByPlaceholder('عنوان...');
  await titleInput.fill('عنوان با گزاشتم');
  const ed = page.locator('[contenteditable=true]').first();
  await ed.click();
  await page.keyboard.insertText('کتاب را گزاشتم و میخام حزور پیدا کنم و اين کتاب ها را بخوانم.');

  // Open Spellcheck panel via Ctrl+Shift+S shortcut & enable it
  await page.keyboard.press('Control+Shift+S');
  const panel = page.getByRole('dialog', { name: 'غلط‌یاب هوشمند محلی' });
  await expect(panel).toBeVisible();
  await panel.getByLabel('فعال‌سازی غلط‌یاب زنده').check();

  // Assets lazy-loaded strictly from same-origin
  await expect.poll(() => spellRequests.length, { timeout: 10000 }).toBeGreaterThanOrEqual(2);
  expect(external).toEqual([]);

  // Detects title typo + body errors; میخام stays quiet while informal is OFF
  await expect(panel).toContainText('عنوان نوشته');
  await expect(panel).toContainText('حزور');
  await expect(panel).toContainText('کتاب ها');
  await expect(panel).toContainText('اين');
  await expect(panel).not.toContainText('«میخام»');

  // Enable informal mode -> detects میخام -> می‌خواهم
  await panel.getByLabel(/تشخیص محاوره/).check();
  await expect(panel).toContainText('میخام');
  await expect(panel).toContainText('می\u200cخواهم');

  // Batch fix unambiguous issues (2 گزاشتم + اين + کتاب ها = 4) and verify Undo restores both title and body
  await panel.getByRole('button', { name: /اصلاح .* مورد مطمئن/ }).click();
  await expect(titleInput).toHaveValue('عنوان با گذاشتم');
  await expect(ed).toContainText('این کتاب\u200cها');
  await page.keyboard.press('Escape');
  await page.getByText('برگرداندن', { exact: true }).click();
  await expect(titleInput).toHaveValue('عنوان با گزاشتم');
  await expect(ed).toContainText('اين کتاب ها');

  // Ignore گزاشتم -> persists across reload -> remove individual chip brings it back
  await page.getByRole('button', { name: 'غلط‌یاب هوشمند محلی' }).click();
  await panel.getByRole('button', { name: 'نادیده‌گرفتن گزاشتم' }).first().click();
  await expect(panel).not.toContainText('«گزاشتم»');
  await expect(panel.getByRole('button', { name: 'حذف گزاشتم از لیست نادیده‌گرفته‌ها' })).toBeVisible();
  await expect(page.getByText('ذخیره شد ✓')).toBeVisible({ timeout: 7500 });
  await page.reload();
  await page.getByRole('button', { name: 'غلط‌یاب هوشمند محلی' }).click();
  await expect(panel).toContainText('حزور');
  await expect(panel).not.toContainText('«گزاشتم»');
  await panel.getByRole('button', { name: 'حذف گزاشتم از لیست نادیده‌گرفته‌ها' }).click();
  await expect(panel).toContainText('«گزاشتم»');

  // Night theme renders panel AND full page background cleanly without errors
  await page.keyboard.press('Escape');
  await page.getByTitle('فونت، رنگ کاغذ و تنظیمات').click();
  await page.getByRole('button', { name: 'شب' }).click();
  await page.keyboard.press('Escape');
  await expect
    .poll(() => page.evaluate(() => getComputedStyle(document.body).backgroundColor))
    .toBe('rgb(21, 22, 20)');
  await page.getByRole('button', { name: 'غلط‌یاب هوشمند محلی' }).click();
  await expect(panel).toBeVisible();
  await expect(panel.locator('.hiss-spell-badge-error').first()).toBeVisible();

  // Verify zero horizontal overflow on 390px and 320px mobile viewports
  await page.keyboard.press('Escape');
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  }
});

test('v0.7.0 spellcheck works in Article mode and Proposal mode without breaking citations/placeholders', async ({ page }) => {
  await page.goto('/');
  await page.locator('#start input').fill('پژوهشگر');
  await page.getByRole('checkbox', { name: /دانشجوی دانشگاه اصفهان/ }).check();
  await page.getByLabel('مقطع تحصیلی').selectOption({ label: 'کارشناسی ارشد' });
  await page.locator('#start button').click();
  await expect(page.getByPlaceholder('عنوان...')).toBeVisible();

  // ---- Article Mode ----
  await page.getByRole('button', { name: 'نوشتن مقاله' }).first().click();
  await page.getByPlaceholder('عنوان...').fill('مقاله آزمایشی');
  const ed = page.locator('[contenteditable=true]').first();
  await ed.click();
  await page.keyboard.insertText('در این مقاله کتاب را گزاشتم و حزور یافتم');

  // Add a reference citation right inside the article
  await page.getByTitle('درج منبع / ارجاع درون‌متنی [۱]').click();
  const refDialog = page.getByRole('dialog');
  await refDialog.getByPlaceholder('نویسنده (مثلاً: رضایی)').fill('احمدی');
  await refDialog.getByPlaceholder('عنوان کتاب یا مقاله').fill('مقاله نمونه');
  await refDialog.getByRole('button', { name: 'افزودن و ارجاع' }).click();
  await expect(ed).toContainText('[۱]');

  // Enable spellcheck & fix گزاشتم -> گذاشتم while citation [۱] stays untouched
  await page.getByRole('button', { name: 'غلط‌یاب هوشمند محلی' }).click();
  const panel = page.getByRole('dialog', { name: 'غلط‌یاب هوشمند محلی' });
  await panel.getByLabel('فعال‌سازی غلط‌یاب زنده').check();
  await expect(panel).toContainText('نوشتن مقاله');
  await expect(panel).toContainText('گزاشتم');
  await expect(panel).toContainText('حزور');
  await panel.getByRole('button', { name: 'گذاشتم', exact: true }).click();
  await expect(ed).toContainText('گذاشتم');
  await expect(ed).toContainText('[۱]');
  await page.keyboard.press('Escape');
  await page.getByText('برگرداندن', { exact: true }).click();
  await expect(ed).toContainText('گزاشتم');
  await expect(ed).toContainText('[۱]');

  // Article mobile overflow check
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  await page.setViewportSize({ width: 1280, height: 800 });

  // ---- Proposal Mode ----
  await page.getByRole('button', { name: 'پروپوزال' }).first().click();
  await expect(page.locator('main.proposal')).toBeVisible();
  const titleField = page.locator('main.proposal [name="title"]');
  const answer0 = page.locator('main.proposal #answer0');
  await titleField.fill('پروپوزال با گزاشتم');
  await answer0.fill('در [[شکل 1]] داده‌ها را گزاشتم و حزور یافتم [^1].');

  // Spellcheck button MUST be visible in Proposal mode
  await page.getByRole('button', { name: 'غلط‌یاب هوشمند محلی' }).click();
  await expect(panel).toContainText('پروپوزال دانشگاه اصفهان');
  await expect(panel).toContainText('عنوان فارسی');
  await expect(panel).toContainText('گزاشتم');
  await expect(panel).toContainText('حزور');
  // Placeholder tokens [[شکل 1]] and [^1] must NOT be flagged
  await expect(panel).not.toContainText('«شکل»');

  // Jump-to-issue selects exact flagged word inside Proposal title input
  await panel.getByRole('button', { name: /عنوان فارسی/ }).click();
  await expect(titleField).toBeFocused();
  const selText = await titleField.evaluate((el: HTMLInputElement) => el.value.slice(el.selectionStart ?? 0, el.selectionEnd ?? 0));
  expect(selText).toBe('گزاشتم');

  // Batch fix both گزاشتم occurrences (title + answer0) & verify Undo restores both fields
  await page.getByRole('button', { name: 'غلط‌یاب هوشمند محلی' }).click();
  await panel.getByRole('button', { name: /اصلاح .* مورد مطمئن/ }).click();
  await expect(titleField).toHaveValue('پروپوزال با گذاشتم');
  await expect(answer0).toHaveValue('در [[شکل 1]] داده‌ها را گذاشتم و حزور یافتم [^1].');
  await page.keyboard.press('Escape');
  await page.getByText('برگرداندن', { exact: true }).click();
  await expect(titleField).toHaveValue('پروپوزال با گزاشتم');
  await expect(answer0).toHaveValue('در [[شکل 1]] داده‌ها را گزاشتم و حزور یافتم [^1].');

  // Ignore حزور in Proposal mode and verify persistence across reload
  await page.getByRole('button', { name: 'غلط‌یاب هوشمند محلی' }).click();
  await panel.getByRole('button', { name: 'نادیده‌گرفتن حزور' }).click();
  await expect(panel).not.toContainText('«حزور»');
  await expect(page.getByText('ذخیره شد ✓')).toBeVisible({ timeout: 7500 });
  await page.reload();
  await page.getByRole('button', { name: 'غلط‌یاب هوشمند محلی' }).click();
  await expect(panel).toContainText('پروپوزال دانشگاه اصفهان');
  await expect(panel).not.toContainText('«حزور»');

  // Proposal mobile overflow check (390px and 320px)
  await page.keyboard.press('Escape');
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  }
});
