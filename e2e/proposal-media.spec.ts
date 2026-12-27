import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { unzipSync, strFromU8 } from 'fflate';

for (const degree of ['bachelor', 'master', 'phd']) {
  test('signature, figure and editable table ' + degree, async ({ page, browser, baseURL }, info) => {
    const bachelor = degree === 'bachelor';
    await page.goto('/');
    await page.locator('#start input').fill('کاربر آزمایشی');
    await page.getByLabel('دانشجوی دانشگاه اصفهان').check();
    await page.getByLabel('مقطع تحصیلی').selectOption(degree);
    await page.locator('#start button').click();
    await page.getByRole('button', { name: 'پروپوزال', exact: true }).click();
    const field = (key: string) => page.locator('main input[name="' + key + '"]');
    const fill = async (values: Record<string, string>) => {
      for (const [k, v] of Object.entries(values)) await field(k).fill(v);
    };
    await fill({
      name: 'سارا نمونه',
      student: '۱۲۳۴۵۶۷۸',
      title: 'کاهش مصرف آب در آبیاری فضای سبز دانشگاه',
      english: 'Reducing Water Use in Campus Irrigation',
      faculty: 'علوم و فناوری',
      major: 'مدیریت منابع آب',
    });
    if (bachelor) await fill({ credits: '۱۰۸', date: '۱۴۰۵/۰۸/۱۲' });
    else await fill({ field: 'مهندسی آب' });
    const [stamp, chart] = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 440;
      canvas.height = 156;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#244887';
      ctx.textAlign = 'center';
      ctx.font = 'bold 62px sans-serif';
      ctx.fillText('امضای نمونه', 220, 95);
      ctx.strokeStyle = '#244887';
      ctx.lineWidth = 5;
      ctx.strokeRect(6, 6, 428, 144);
      const stamp = canvas.toDataURL();
      canvas.width = 1080;
      canvas.height = 354;
      ctx.fillStyle = '#f1f6f5';
      ctx.fillRect(0, 0, 1080, 354);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#17373e';
      ctx.font = 'bold 34px sans-serif';
      ctx.fillText('مصرف روزانهٔ آب در سه روش آبیاری', 1020, 59);
      ['زمان ثابت', 'بر پایهٔ دما', 'بر پایهٔ رطوبت'].forEach((t, i) => {
        const value = [120, 96, 78][i],
          y = 91 + i * 77;
        ctx.fillStyle = '#17373e';
        ctx.font = '28px sans-serif';
        ctx.fillText(t, 1020, y + 32);
        ctx.fillStyle = ['#94adae', '#487a81', '#167966'][i];
        ctx.fillRect(755 - value * 4.6, y, value * 4.6, 43);
        ctx.fillStyle = '#17373e';
        ctx.fillText(value.toLocaleString('fa') + ' لیتر', 733 - value * 4.6, y + 32);
      });
      return [stamp, canvas.toDataURL()];
    });
    const image = (url: string) => ({
      name: 'demo.png',
      mimeType: 'image/png',
      buffer: Buffer.from(url.split(',')[1], 'base64'),
    });
    await page.getByLabel('بارگذاری تصویر امضا').setInputFiles(image(stamp));
    await expect(page.getByAltText('امضای دانشجو')).toBeVisible();
    await page.locator('summary').nth(1).click();
    await fill({ advisor0: 'دکتر الف نمونه' });
    await expect(field('sign0')).toHaveCount(0);
    if (!bachelor) {
      await fill({ institution0: 'دانشگاه اصفهان', specialty0: 'آبیاری', role0: 'راهنما' });
      await page.locator('summary').nth(2).click();
      await page.getByLabel('کاربردی', { exact: true }).check();
      await page.locator('summary').nth(3).click();
      await fill({
        fa0: 'آبیاری',
        en0: 'Irrigation',
        fa1: 'رطوبت خاک',
        en1: 'Soil moisture',
        fa2: 'مصرف آب',
        en2: 'Water use',
      });
      await page.locator('summary').last().click();
      await page.getByLabel(/تصویر امضای من/).check();
      const stages = ['مطالعه منابع', 'طراحی آزمایش', 'جمع‌آوری داده‌ها', 'تحلیل نتایج', 'نگارش گزارش'];
      for (let i = 0; i < stages.length; i++) {
        const row = page.locator('section table tbody tr').nth(i);
        await row.locator('input[type=text]').fill(stages[i]);
        await row.locator('input[type=checkbox]').nth(i).check();
      }
    }
    const answer = (i: number) => page.locator('#answer' + i);
    await answer(0).fill(
      'در محوطهٔ دانشگاه، نیاز آبی باغچه‌های آفتاب‌گیر و سایه‌دار یکسان نیست. در این طرح سه روش آبیاری را با داده‌های ساختگی مقایسه می‌کنیم تا نقش رطوبت خاک در کاهش مصرف آب روشن شود.',
    );
    page.once('dialog', (d) => d.accept('Soil moisture'));
    await page.getByText('افزودن پاورقی').first().click();
    await page.getByLabel('افزودن شکل').first().setInputFiles(image(chart));
    await expect(page.getByAltText('شکل 1')).toBeVisible();
    await field('caption1').fill('مقایسهٔ مصرف آب برای قطعه‌های هم‌اندازه با داده‌های فرضی');
    await answer(1).fill(
      'برای هر قطعه، حجم آب مصرفی را در ساعت ثابتی ثبت می‌کنیم. میانگین روزانه ملاک مقایسه است.',
    );
    await page.getByRole('button', { name: 'افزودن جدول' }).nth(1).click();
    await page.getByRole('button', { name: '+ ردیف' }).click();
    await field('caption2').fill('مقایسهٔ سه روش آبیاری در یک هفتهٔ فرضی');
    const data = [
      'روش آبیاری',
      'لیتر در روز',
      'کاهش مصرف',
      'زمان ثابت',
      '۱۲۰',
      '۰٪',
      'بر پایهٔ دما',
      '۹۶',
      '۲۰٪',
      'بر پایهٔ رطوبت',
      '۷۸',
      '۳۵٪',
    ];
    const cells = page.locator('.custom-grid input');
    await expect(cells).toHaveCount(12);
    for (let i = 0; i < data.length; i++) await cells.nth(i).fill(data[i]);
    await answer(2).fill(
      'در طرح‌های مشابه، زمان آبیاری بر اساس دمای روز تغییر می‌کند. در این مطالعه، اثر رطوبت خاک را نیز جداگانه می‌سنجیم.',
    );
    await answer(3).fill(
      'سه قطعهٔ هم‌اندازه، حسگر رطوبت و کنتور آب برای اجرای طرح در نظر گرفته شده‌اند.',
    );
    if (!bachelor) {
      await answer(4).fill(
        'آیا آبیاری بر پایهٔ رطوبت خاک می‌تواند مصرف آب را بدون کاهش رشد گیاه کم کند؟',
      );
      await answer(5).fill('هدف، یافتن روشی برای کاهش مصرف آب در باغچه‌های دانشگاه است.');
      await answer(6).fill('هر هفته روش آبیاری قطعه‌ها جابه‌جا می‌شود تا اثر تفاوت خاک کاهش یابد.');
      await answer(7).fill('حجم مصرف، رطوبت خاک و رشد گیاه را برای هر روش مقایسه می‌کنیم.');
    }
    await answer(bachelor ? 4 : 9).fill(
      'گروه آزمایشی آب. گزارش شبیه‌سازی آبیاری دانشگاه، ۱۴۰۵. منبع ساختگی برای نمایش قالب.\nDemo Water Group (2026). Campus Irrigation. Fictional example.',
    );
    await expect(page.locator('.ref-row')).toHaveCount(2);
    await answer(2).focus();
    await answer(2).press('End');
    await page
      .getByLabel(/درج ارجاع در/)
      .nth(2)
      .selectOption('1');
    await expect(answer(2)).toHaveValue(/\[۱\]/);
    await page.getByLabel('انتقال منبع 1 به پایین').click();
    await expect(answer(2)).toHaveValue(/\[۲\]/);
    await expect(page.locator('.ref-row textarea').first()).toHaveValue(/^Demo/);
    if (degree === 'master') {
      await page.getByLabel('جابه‌جایی منبع 2').dragTo(page.locator('.ref-row').first());
      await expect(answer(2)).toHaveValue(/\[۱\]/);
    }
    await page.waitForTimeout(1100);
    await page.reload();
    await expect(cells.last()).toHaveValue('۳۵٪');
    await expect(page.getByAltText('امضای دانشجو')).toBeVisible();
    const download = page.waitForEvent('download');
    await page.getByText('دانلود Word').click();
    const path = info.outputPath('demo-' + degree + '.docx');
    await (await download).saveAs(path);
    const zip = unzipSync(await readFile(path));
    const xml = strFromU8(zip['word/document.xml']);
    expect(xml.match(/<w:drawing>/g)).toHaveLength(bachelor ? 3 : 5);
    expect(xml.includes('[[شکل')).toBe(false);
    expect(xml.includes('[[جدول')).toBe(false);
    expect(xml.includes('[۱]')).toBe(true);
    expect(xml.includes('[۲]')).toBe(true);
    expect(xml.includes('w:tr2bl')).toBe(false);
    if (!bachelor) expect(xml.includes('زمان مورد نیاز بر حسب ماه')).toBe(true);
    expect(xml.includes('۳۵٪')).toBe(true);
    expect(xml.includes('مقایسۀ سه روش')).toBe(true);
    expect(Object.keys(zip).filter((n) => n.startsWith('word/media/proposal'))).toHaveLength(2);
    if (degree === 'master') {
      await page.locator('button[title^="نوشته‌های من"]').click();
      const backup = page.waitForEvent('download');
      await page.getByText('بکاپ JSON', { exact: true }).click();
      const buffer = await readFile(await (await backup).path());
      expect(JSON.parse(buffer.toString()).images).toHaveLength(2);
      const fresh = await browser.newPage({ baseURL });
      try {
        await fresh.goto('/');
        await fresh.locator('#start input').fill('پشتیبان');
        await fresh.getByLabel('دانشجوی دانشگاه اصفهان').check();
        await fresh.getByLabel('مقطع تحصیلی').selectOption('master');
        await fresh.locator('#start button').click();
        await fresh.locator('button[title^="نوشته‌های من"]').click();
        fresh.on('dialog', (d) => d.accept('1'));
        await fresh
          .locator('input[type=file][accept="application/json"]')
          .setInputFiles({ name: 'archive.json', mimeType: 'application/json', buffer });
        await fresh
          .getByText('کاهش مصرف آب در آبیاری فضای سبز دانشگاه', { exact: true })
          .first()
          .click();
        await expect(fresh.getByAltText('امضای دانشجو')).toBeVisible();
        await expect(fresh.getByAltText('شکل 1')).toBeVisible();
        await expect(fresh.locator('.custom-grid input').last()).toHaveValue('۳۵٪');
      } finally {
        await fresh.close();
      }
      await page.keyboard.press('Escape');
    }
    await page.getByText('حذف امضا').click();
    await expect(page.getByAltText('امضای دانشجو')).toHaveCount(0);
  });
}
