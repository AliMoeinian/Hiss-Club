import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { unzipSync, strFromU8 } from 'fflate';

for (const degree of ['bachelor', 'master', 'phd']) {
  test('University proposal ' + degree, async ({ page }, info) => {
    const bachelor = degree === 'bachelor';
    if (degree === 'phd') await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await page.locator('#start input').fill('آزمایش');
    const opt = page.getByLabel('دانشجوی دانشگاه اصفهان');
    await opt.check();
    await page.getByLabel('مقطع تحصیلی').selectOption(degree);
    await page.locator('#start button').click();
    const mode = page.getByRole('button', { name: 'پروپوزال', exact: true });
    await mode.click();
    await expect(page.locator('main textarea')).toHaveCount(bachelor ? 5 : 9);
    const field = (name: string) => page.locator('main input[name="' + name + '"]');
    await expect(field('name')).toHaveValue('');
    await field('title').fill('عنوان آزمایشی');
    await field('name').fill('دانشجوی نمونه');
    await field('english').fill('Research & Development');
    if (!bachelor) {
      await field('field').fill('ادبیات');
      await page.getByLabel('مرحله ۱', { exact: true }).fill('ارزیابی');
      await page.getByLabel('مرحله ۱ ماه ۳', { exact: true }).check();
    }
    await page.locator('summary').nth(1).click();
    await page.getByText('افزودن استاد', { exact: false }).click();
    await field('advisor1').fill('استاد دوم');
    await page.locator('#answer0').fill('متن Mixed English آزمایشی');
    page.once('dialog', (d) => d.accept('توضیح Footnote'));
    await page.getByText('افزودن پاورقی').first().click();
    await page.locator('textarea').last().fill('English Reference 2026\nمنبع فارسی');
    page.once('dialog', (d) => d.accept('Second note'));
    await page.getByText('افزودن پاورقی').last().click();
    if (degree === 'phd') {
      await page.locator('#answer1').fill('متن آزمایشی برای صفحه‌بندی\n'.repeat(320));
      page.once('dialog', (d) => d.accept('Third note'));
      await page.getByText('افزودن پاورقی').first().click();
    }
    await page.waitForTimeout(1000);
    await page.reload();
    await expect(page.locator('#answer0')).toHaveValue(
      'متن Mixed English آزمایشی[^1]' + (degree === 'phd' ? '[^3]' : ''),
    );
    const event = page.waitForEvent('download');
    await page.getByText('دانلود Word').click();
    const path = info.outputPath(degree + '.docx');
    await (await event).saveAs(path);
    const zip = unzipSync(await readFile(path));
    const xml = strFromU8(zip['word/document.xml']);
    for (const attr of ['B Zar', 'Times New Roman', 'footnoteReference'])
      expect(xml.includes(attr)).toBe(true);
    expect(xml.match(/<w:footnoteReference /g)).toHaveLength(degree === 'phd' ? 3 : 2);
    for (const part of ['word/document.xml', 'word/settings.xml']) {
      const data = strFromU8(zip[part]);
      expect(data.includes('w:numRestart w:val="eachPage"')).toBe(true);
      expect(data.includes('w:numStart w:val="1"')).toBe(true);
    }
    const footer = strFromU8(zip['word/footer1.xml']);
    for (const attr of [' PAGE ', 'fa-IR', 'B Zar', '۱', 'w:rtl']) expect(footer).toContain(attr);
    expect(xml).not.toMatch(/\{\w+\}/);
    for (const s of [
      'استاد دوم',
      'Mixed English',
      'English Reference',
      bachelor ? 'پروژه پاياني' : degree === 'phd' ? 'دکترا' : 'کارشناسی ارشد',
    ])
      expect(xml.replace(/<[^>]*>/g, '')).toContain(s);
    if (!bachelor)
      for (const s of ['ادبیات', '✓', 'منشور اخلاق پژوهش'])
        expect(xml.replace(/<[^>]*>/g, '')).toContain(s);
    expect(strFromU8(zip['word/footnotes.xml'])).toContain('Footnote');
    expect(Object.keys(zip).filter((n) => n.startsWith('word/media/'))).toHaveLength(bachelor ? 1 : 2);
    await page.locator('button[title^="حساب محلی"]').click();
    const dialog = page.getByRole('dialog');
    if (bachelor) await dialog.getByLabel('مقطع تحصیلی').selectOption('phd');
    else await dialog.getByLabel('دانشجوی دانشگاه اصفهان').uncheck();
    await dialog.getByRole('button', { name: 'ذخیره', exact: true }).click();
    if (bachelor) {
      await mode.click();
      await expect(field('field')).toBeVisible();
      await expect(field('title')).toHaveValue('');
    } else {
      await expect(mode).toHaveCount(0);
      await expect(page.locator('main.proposal')).toHaveCount(0);
      await expect(page.getByPlaceholder('عنوان...')).toBeVisible();
      await page.reload();
      await expect(page.getByPlaceholder('عنوان...')).toBeVisible();
      await page.locator('button[title^="حساب محلی"]').click();
      await dialog.getByLabel('دانشجوی دانشگاه اصفهان').check();
      await dialog.getByLabel('مقطع تحصیلی').selectOption(degree);
      await dialog.getByRole('button', { name: 'ذخیره', exact: true }).click();
      await mode.click();
      await expect(field('title')).toHaveValue('عنوان آزمایشی');
    }
  });
}

test('name dialog, optional enrollment and switching back to a note', async ({ page }) => {
  await page.goto('/');
  await page.locator('header button').first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('دانشجوی دانشگاه اصفهان')).not.toBeChecked();
  await dialog.locator('input[type=text]').fill('آزمایش');
  await dialog.locator('button[type=submit]').click();
  const mode = page.getByRole('button', { name: 'پروپوزال', exact: true });
  const title = page.getByPlaceholder('عنوان...');
  await title.fill('یادداشت قبلی');
  await expect(mode).toHaveCount(0);
  await page.locator('button[title^="حساب محلی"]').click();
  await dialog.getByLabel('دانشجوی دانشگاه اصفهان').check();
  await dialog.getByRole('button', { name: 'ذخیره', exact: true }).click();
  await mode.click();
  await page.locator('#answer0').fill('پاسخ مستقل');
  await page.getByRole('button', { name: 'نوشتن متن', exact: true }).click();
  await expect(title).toHaveValue('یادداشت قبلی');
  await mode.click();
  await expect(page.locator('#answer0')).toHaveValue('پاسخ مستقل');
});

test('quick reload restores a pending proposal without a phantom concurrent copy', async ({ page }) => {
  await page.goto('/');
  await page.locator('#start input').fill('تست');
  await page.getByLabel('دانشجوی دانشگاه اصفهان').check();
  await page.locator('#start button').click();
  await page.getByRole('button', { name: 'پروپوزال', exact: true }).click();
  const name = page.locator('main input[name=title]');
  await name.fill('نسخه اصلی');
  await page.waitForTimeout(3000);
  await page.locator('#answer0').fill('تغییر قبل از مهلت ذخیره');
  await page.reload();
  await expect(page.locator('#answer0')).toHaveValue('تغییر قبل از مهلت ذخیره');
  await page.locator('button[title^="نوشته‌های من"]').click();
  await expect(page.getByRole('dialog')).not.toContainText('نسخه هم‌زمان');
});
