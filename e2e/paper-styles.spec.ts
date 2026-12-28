import { test, expect } from '@playwright/test';

function parseRgb(str: string): [number, number, number] {
  const m = str.match(/\d+/g);
  if (!m || m.length < 3) throw new Error('Unexpected rgb: ' + str);
  return [Number(m[0]), Number(m[1]), Number(m[2])];
}
function lum([r, g, b]: [number, number, number]): number {
  const f = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
function contrast(a: string, b: string): number {
  const l1 = lum(parseRgb(a));
  const l2 = lum(parseRgb(b));
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

test('all 8 paper themes pass WCAG contrast and all 6 paper styles apply, persist, and work in Proposal mode', async ({ page }) => {
  await page.goto('/');
  await page.locator('#start input').fill('نویسنده');
  await page.getByRole('checkbox', { name: /دانشجوی دانشگاه اصفهان/ }).check();
  await page.locator('#start button').click();
  await expect(page.getByPlaceholder('عنوان...')).toBeVisible();

  const themeLabels = ['کرم', 'سپیا', 'مریم‌گلی', 'آبی آرام', 'گلبهی', 'سفید', 'شب', 'ذغالی'];
  for (const label of themeLabels) {
    await page.getByTitle('فونت، رنگ کاغذ و تنظیمات').click();
    await page.getByRole('button', { name: label, exact: true }).click();
    await page.keyboard.press('Escape');
    const colors = await page.evaluate(() => ({
      bg: getComputedStyle(document.body).backgroundColor,
      ink: getComputedStyle(document.body).color,
    }));
    const ratio = contrast(colors.bg, colors.ink);
    expect(ratio, `contrast for theme ${label} (${colors.ink} on ${colors.bg})`).toBeGreaterThanOrEqual(4.5);
  }

  // Test all 6 paper styles
  const styles: Array<[string, string]> = [
    ['ساده', 'plain'],
    ['خط‌دار', 'lined'],
    ['دفتر', 'notebook'],
    ['نقطه‌چین', 'dotted'],
    ['شطرنجی', 'grid'],
    ['بافت‌دار', 'kraft'],
  ];
  for (const [label, id] of styles) {
    await page.getByTitle('فونت، رنگ کاغذ و تنظیمات').click();
    await page.getByRole('button', { name: label, exact: true }).click();
    await page.keyboard.press('Escape');
    await expect.poll(() => page.evaluate(() => document.documentElement.getAttribute('data-paper'))).toBe(id);
  }

  // Leave on sepia + notebook and verify persistence across reload
  await page.getByTitle('فونت، رنگ کاغذ و تنظیمات').click();
  await page.getByRole('button', { name: 'سپیا', exact: true }).click();
  await page.getByRole('button', { name: 'دفتر', exact: true }).click();
  await page.keyboard.press('Escape');
  await page.reload();
  await expect.poll(() => page.evaluate(() => document.documentElement.getAttribute('data-theme'))).toBe('sepia');
  await expect.poll(() => page.evaluate(() => document.documentElement.getAttribute('data-paper'))).toBe('notebook');

  // Verify lined/notebook ruling applies to Proposal textarea too
  await page.getByRole('button', { name: 'پروپوزال' }).first().click();
  const bgImg = await page.locator('main.proposal #answer0').evaluate((el) => getComputedStyle(el).backgroundImage);
  expect(bgImg).toContain('linear-gradient');

  // Zero overflow on 390px and 320px
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  }
});
