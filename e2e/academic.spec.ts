import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

test('full academic archive and Word after polish', async ({ page, browser, baseURL }, info) => {
  test.setTimeout(100000);
  const dataUrl = 'data:image/png;base64,' + (await readFile('public/icon.png', 'base64'));
  const requests = new Set<string>();
  const record = (url: string) => {
    if (url.startsWith('http')) requests.add(new URL(url).origin);
  };
  page.on('request', (r) => record(r.url()));
  await page.goto('/');
  await page.locator('#start input').fill('تست');
  await page.locator('#start button').click();
  await page.locator('#workspace').waitFor();
  const settings = await page.evaluate(() => JSON.parse(localStorage.getItem('hissclub_settings_v1')!));
  const date = new Date().toISOString();
  const images = Array.from({ length: 30 }, (_, i) => ({
    id: 'img_' + i,
    mime: 'image/png',
    name: 'test.png',
    width: 180,
    height: 180,
    dataUrl,
    createdAt: date,
  }));
  const text =
    'متن 123 ' +
    Array.from({ length: 40 }, (_, i) => '[' + (i + 1) + ']').join(' ') +
    Array.from({ length: 20 }, (_, i) => '[^' + (i + 1) + ']').join(' ');
  const content = [
    text,
    ':::table-latex آمار\n| نام | مقدار |\n| --- | --- |\n| آزمایش | 123 |\n:::',
    ...images.map((i) => '![تصویر](hiss-img:' + i.id + ')'),
    ...Array.from({ length: 20 }, (_, i) => '[^' + (i + 1) + ']: note https://example.org/' + i),
    ...Array.from({ length: 40 }, (_, i) => '[@' + (i + 1) + ']: Study 10.1234/ABC.' + i),
  ].join('\n\n');
  const doc = {
    id: 'article',
    title: 'پژوهش 123',
    content,
    wordGoal: 500,
    docMode: 'article',
    createdAt: date,
    updatedAt: date,
    pinned: false,
  };
  const archive = {
    version: 2,
    createdAt: date,
    docs: [doc, { ...doc, id: 'copy', title: 'کپی' }],
    settings,
    images,
  };
  const drawer = 'button[title^="نوشته‌های من"]';
  const file = 'input[type=file][accept="application/json"]';
  page.on('dialog', (d) => d.accept('1'));
  await page.locator(drawer).click();
  await page.locator(file).setInputFiles({
    name: 'source.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(archive)),
  });
  await page.getByText('پژوهش 123', { exact: true }).first().click();
  await expect(page.locator('[data-ref-id]')).toHaveCount(40);
  await page.locator('[title^="اصلاح هوشمند"]').click();
  await expect(page.getByPlaceholder('عنوان...')).toHaveValue('پژوهش ۱۲۳');
  await page.reload();
  await expect(page.locator('[data-ref-id]')).toHaveCount(40);
  await expect(page.locator('[data-fn-id]')).toHaveCount(20);
  await page.locator(drawer).click();
  const pending = page.waitForEvent('download');
  await page.getByText('بکاپ JSON', { exact: true }).click();
  const buffer = await readFile(await (await pending).path());
  const parsed = JSON.parse(buffer.toString());
  expect(parsed.images).toHaveLength(30);
  const polished = parsed.docs.find((d: any) => d.title === 'پژوهش ۱۲۳');
  expect(polished.content).toContain('10.1234/ABC.39');
  expect(polished.content).toContain('https://example.org/19');
  const fresh = await browser.newPage({ baseURL });
  fresh.on('request', (r) => record(r.url()));
  fresh.on('dialog', (d) => d.accept('1'));
  await fresh.goto('/');
  await fresh.locator('#start input').fill('تازه');
  await fresh.locator('#start button').click();
  await fresh.locator(drawer).click();
  await fresh
    .locator(file)
    .setInputFiles({ name: 'restore.json', mimeType: 'application/json', buffer });
  await fresh.getByText('پژوهش ۱۲۳', { exact: true }).first().click();
  await expect(fresh.locator('#workspace img')).toHaveCount(30);
  await expect(fresh.locator('[data-ref-id]')).toHaveCount(40);
  await expect(fresh.locator('[data-fn-id]')).toHaveCount(20);
  await expect(fresh.locator('table')).toHaveCount(1);
  await fresh.locator('[title^="خروجی Word"]').click();
  const word = fresh.waitForEvent('download', { timeout: 45000 });
  await fresh.getByText('خروجی Word (.docx)').click();
  await (await word).saveAs(info.outputPath('academic.docx'));
  expect([...requests]).toEqual([new URL(baseURL!).origin]);
  await fresh.close();
});
