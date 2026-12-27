import { test, expect } from '@playwright/test';
import { zipSync, strToU8 } from 'fflate';

test('import ordered references, move, disable enrollment and recover the draft', async ({ page }) => {
  await page.goto('/');
  await page.locator('#start input').fill('آزمایش');
  await page.getByLabel('دانشجوی دانشگاه اصفهان').check();
  await page.locator('#start button').click();
  await page.getByPlaceholder('عنوان...').fill('نوشته اصلی');
  const mode = page.getByRole('button', { name: 'پروپوزال', exact: true });
  await mode.click();
  const add = page.getByText('افزودن به انتهای فهرست');
  const entries = page.locator('.ref-row textarea');
  await entries.first().fill('قبل');
  await page.getByText('چسباندن فهرست منابع').click();
  await page.getByLabel('فهرست منابع', { exact: true }).fill('[9] B\n\n[۲] A\n[٣] ج');
  await expect(page.getByLabel('پیش‌نمایش منابع').locator('li')).toHaveCount(3);
  await add.click();
  await page.getByText('ورود از فایل').click();
  await page
    .getByLabel('فایل منابع')
    .setInputFiles({
      name: 'refs.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from('id,Reference\n1,"[11] Lee, J."\n2,Smith'),
    });
  await add.click();
  await page.getByText('ورود از فایل').click();
  const data = zipSync({
    'xl/workbook.xml': strToU8(
      '<workbook xmlns:r="rel"><sheets><sheet name="Sheet" r:id="x"/></sheets></workbook>',
    ),
    'xl/_rels/workbook.xml.rels': strToU8(
      '<Relationships><Relationship Id="x" Type="r/worksheet" Target="/xl/worksheets/sheet1.xml"/></Relationships>',
    ),
    'xl/sharedStrings.xml': strToU8('<sst><si><t>منبع</t></si><si><t>[۴] د</t></si></sst>'),
    'xl/worksheets/sheet1.xml': strToU8(
      '<worksheet><sheetData><row><c r="B1" t="s"><v>0</v></c></row><row><c r="B2" t="s"><v>1</v></c></row><row><c r="B3" t="inlineStr"><is><t>[۵] ه</t></is></c></row></sheetData></worksheet>',
    ),
  });
  await page
    .getByLabel('فایل منابع')
    .setInputFiles({
      name: 'sources.xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: Buffer.from(data),
    });
  await add.click();
  expect(
    await entries.evaluateAll((nodes) => nodes.map((n) => (n as HTMLTextAreaElement).value)),
  ).toEqual(['قبل', 'B', 'A', 'ج', 'Lee, J.', 'Smith', 'د', 'ه']);
  await page.getByLabel('انتقال منبع 8 به بالا').click();
  await page.locator('button[title^="حساب محلی"]').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('دانشجوی دانشگاه اصفهان').uncheck();
  await dialog.getByRole('button', { name: 'ذخیره', exact: true }).click();
  await expect(page.getByPlaceholder('عنوان...')).toHaveValue('نوشته اصلی');
  await expect(page.locator('main.proposal')).toHaveCount(0);
  await page.reload();
  await expect(page.getByPlaceholder('عنوان...')).toHaveValue('نوشته اصلی');
  await page.locator('button[title^="حساب محلی"]').click();
  await dialog.getByLabel('دانشجوی دانشگاه اصفهان').check();
  await dialog.getByRole('button', { name: 'ذخیره', exact: true }).click();
  await mode.click();
  await expect(entries.last()).toHaveValue('د');
  await expect(page.locator('.ref-row strong').last()).toHaveText('[۸]');
});

test('article bulk paste', async ({ page }) => {
  await page.goto('/');
  await page.locator('#start input').fill('تست');
  await page.locator('#start button').click();
  await page.getByRole('button', { name: 'نوشتن مقاله', exact: true }).click();
  await page.getByText('چسباندن فهرست منابع').click();
  await page.getByLabel('فهرست منابع', { exact: true }).fill('[7] first\n[3] second');
  await page.getByText('افزودن به انتهای فهرست').click();
  await expect(page.locator('.hiss-refs textarea').first()).toHaveValue('first');
  await expect(page.locator('.hiss-refs textarea').last()).toHaveValue('second');
});
