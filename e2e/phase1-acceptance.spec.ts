import { test, expect, type Page } from '@playwright/test';

const title = (p: Page) => p.getByPlaceholder('عنوان...');
const body = (p: Page) => p.locator('[contenteditable=true]').first();

async function enter(p: Page) {
  await p.goto('/');
  await p.locator('#start input').fill('تست');
  await p.locator('#start button').click();
  await expect(title(p)).toBeVisible();
}

async function createDoc(p: Page, name: string, text = 'متن آزمایشی') {
  await p.getByTitle('نوشته جدید', { exact: true }).first().click();
  await title(p).fill(name);
  await body(p).fill(text);
  await expect(title(p)).toHaveValue(name);
  await expect(body(p)).toContainText(text);
}

async function openDrawer(p: Page) {
  await p.locator('button[title^="نوشته‌های من"]').click();
  await expect(p.getByRole('dialog')).toBeVisible();
}

test('A04 visibilitychange flushes pending edit before debounce expires', async ({ page }) => {
  await enter(page);
  await createDoc(page, 'Hidden Flush', 'پیش از پنهان شدن');
  await expect(page.getByText('ذخیره شد ✓')).toBeVisible({ timeout: 7500 });

  await title(page).fill('Hidden Flush Updated');
  // Immediately hide the page before the 2.5s debounce timer fires
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForTimeout(350);
  await page.reload();
  await expect(title(page)).toHaveValue('Hidden Flush Updated');
  await expect(body(page)).toContainText('پیش از پنهان شدن');
});

test('A04 simulated quota exceeded shows error without false saved status and recovers on retry', async ({ page }) => {
  await enter(page);
  await createDoc(page, 'Quota Stable', 'نسخه سالم');
  await expect(page.getByText('ذخیره شد ✓')).toBeVisible({ timeout: 7500 });

  await page.evaluate(() => {
    const origPut = IDBObjectStore.prototype.put;
    const origSet = Storage.prototype.setItem;
    Object.defineProperty(window, '__restoreQuota', {
      configurable: true,
      value: () => {
        IDBObjectStore.prototype.put = origPut;
        Storage.prototype.setItem = origSet;
      },
    });
    IDBObjectStore.prototype.put = function (this: IDBObjectStore, value: unknown, key?: IDBValidKey) {
      if (this.name === 'documents') throw new DOMException('Quota exceeded', 'QuotaExceededError');
      return origPut.call(this, value, key);
    };
    Storage.prototype.setItem = function (this: Storage, k: string, v: string) {
      if (k.startsWith('hissclub_pending_')) throw new DOMException('Quota exceeded', 'QuotaExceededError');
      return origSet.call(this, k, v);
    };
  });

  await title(page).fill('Quota Attempt');
  await expect(page.getByRole('alert')).toBeVisible({ timeout: 8000 });
  await expect(page.getByText('ذخیره شد ✓')).toHaveCount(0);

  await page.evaluate(() => Reflect.get(window, '__restoreQuota')());
  await page.getByText('تلاش مجدد').click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByText('ذخیره شد ✓')).toBeVisible({ timeout: 7500 });

  await page.reload();
  await expect(title(page)).toHaveValue('Quota Attempt');
});

test('A04 corrupt JSON stays untouched after reload with no false saved indicator', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.setItem('hissclub_docs_v1', '{broken-json'));
  await page.locator('#start input').fill('تست');
  await page.locator('#start button').click();
  await expect(page.getByText('دانلود داده خام')).toBeVisible();
  await expect(page.getByText('ذخیره شد ✓')).toHaveCount(0);

  await page.reload();
  await expect(page.getByText('دانلود داده خام')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('hissclub_docs_v1'))).toBe('{broken-json');
});

test('A06 two tabs editing two different docs merge without conflict copies', async ({ page, context }) => {
  await enter(page);
  await createDoc(page, 'Doc Alpha', 'متن الف');
  await createDoc(page, 'Doc Beta', 'متن ب');
  await expect(page.getByText('ذخیره شد ✓')).toBeVisible({ timeout: 7500 });

  const tab2 = await context.newPage();
  await tab2.goto('/');
  await expect(title(tab2)).toBeVisible();

  // Tab 1 switches to Alpha, Tab 2 stays on Beta
  await openDrawer(page);
  await page.getByRole('dialog').getByText('Doc Alpha', { exact: true }).first().click();
  await expect(title(page)).toHaveValue('Doc Alpha');
  await expect(title(tab2)).toHaveValue('Doc Beta');

  await title(page).fill('Doc Alpha Edited');
  await title(tab2).fill('Doc Beta Edited');
  await expect(page.getByText('ذخیره شد ✓')).toBeVisible({ timeout: 7500 });
  await expect(tab2.getByText('ذخیره شد ✓')).toBeVisible({ timeout: 7500 });

  await page.reload();
  await openDrawer(page);
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Doc Alpha Edited');
  await expect(dialog).toContainText('Doc Beta Edited');
  await expect(dialog).not.toContainText('نسخه هم‌زمان');
  await tab2.close();
});

test('A06 edits before debounce and closing tabs in reverse order lose neither edit', async ({ page, context }) => {
  await enter(page);
  await createDoc(page, 'Reverse A', 'محتوای اول');
  await createDoc(page, 'Reverse B', 'محتوای دوم');
  await expect(page.getByText('ذخیره شد ✓')).toBeVisible({ timeout: 7500 });

  const tab2 = await context.newPage();
  await tab2.goto('/');
  await expect(title(tab2)).toBeVisible();

  await openDrawer(page);
  await page.getByRole('dialog').getByText('Reverse A', { exact: true }).first().click();
  await expect(title(page)).toHaveValue('Reverse A');
  await expect(title(tab2)).toHaveValue('Reverse B');

  // Edit both before the 2.5s debounce finishes, then close tab2 first
  await title(page).fill('Reverse A Final');
  await title(tab2).fill('Reverse B Final');
  await tab2.close();
  await page.waitForTimeout(350);

  await page.reload();
  await openDrawer(page);
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Reverse A Final');
  await expect(dialog).toContainText('Reverse B Final');
});

test('A06 same-doc edit with tab2 closing before debounce preserves both copies', async ({ page, context }) => {
  await enter(page);
  await createDoc(page, 'Shared Base', 'پایه مشترک');
  await expect(page.getByText('ذخیره شد ✓')).toBeVisible({ timeout: 7500 });

  const tab2 = await context.newPage();
  await tab2.goto('/');
  await expect(title(tab2)).toHaveValue('Shared Base');

  await title(page).fill('Shared From Tab 1');
  await title(tab2).fill('Shared From Tab 2');
  await tab2.close();
  await page.waitForTimeout(350);

  await page.reload();
  await openDrawer(page);
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Shared From Tab 1');
  await expect(dialog).toContainText('Shared From Tab 2');
});
