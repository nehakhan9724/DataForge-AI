import { test, expect } from '@playwright/test';
import fs from 'node:fs';

const SHOTS = 'tests/shots';
fs.mkdirSync(SHOTS, { recursive: true });

async function watchErrors(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && !/favicon|gsi/.test(m.text()) && errors.push(m.text()));
  return errors;
}

async function signIn(page) {
  await page.goto('/');
  await page.getByTestId('dev-login').click();
  await expect(page.getByTestId('loader')).toBeVisible();
  await expect(page.getByTestId('loader')).toBeHidden({ timeout: 8000 });
  await expect(page.getByRole('heading', { name: 'New extraction' })).toBeVisible();
}

async function expectToastAtTop(page, text) {
  const toast = page.locator('[data-toast]').filter({ hasText: text }).first();
  await expect(toast).toBeVisible();
  const box = await toast.boundingBox();
  const vh = page.viewportSize().height;
  expect(box.y).toBeLessThan(Math.min(240, vh * 0.3)); // top of the screen (toasts may stack), never the bottom
  return toast;
}

test('login page: ocean silk, no errors', async ({ page }) => {
  const errors = await watchErrors(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Welcome' })).toBeVisible();
  await page.waitForTimeout(1200);
  const size = await page.locator('canvas.silk').evaluate((c) => [c.width, c.height]);
  expect(size[0]).toBeGreaterThan(400);
  await page.screenshot({ path: `${SHOTS}/01-login.png` });
  expect(errors).toEqual([]);
});

test('api rejects calls without a session or the CSRF header', async ({ request }) => {
  const noHeader = await request.post('/api/extract-text', { data: { text: 'x' } });
  expect(noHeader.status()).toBe(400);
  const noSession = await request.post('/api/extract-text', { data: { text: 'x' }, headers: { 'x-vda': '1' } });
  expect(noSession.status()).toBe(401);
  const dev = await request.post('/api/auth/session', { data: { credential: 'not-a-jwt' }, headers: { 'x-vda': '1' } });
  expect([401, 400]).toContain(dev.status());
});

test('sign in shows the loader, then the workspace', async ({ page }) => {
  const errors = await watchErrors(page);
  await page.goto('/');
  await page.getByTestId('dev-login').click();
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${SHOTS}/02-loader.png` });
  await expect(page.getByTestId('loader')).toBeHidden({ timeout: 8000 });
  await expect(page.getByTestId('empty-state')).toBeVisible();
  await expect(page.getByTestId('account-button')).toContainText('Test User');
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${SHOTS}/03-workspace-empty.png` });
  expect(errors).toEqual([]);
});

test('text extraction: fields, tables, json, copy toast at top', async ({ page }) => {
  await signIn(page);
  await page.getByRole('tab', { name: 'Text' }).click();
  await page.getByTestId('text-input').fill('Invoice INV-2041 from Northwind, total 48,250');
  await page.getByTestId('extract-button').click();
  await expect(page.getByTestId('result')).toBeVisible({ timeout: 20000 });
  await expectToastAtTop(page, 'Extraction complete');
  await expect(page.getByTestId('fields-table').locator('tbody tr')).toHaveCount(5);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/04-result-fields.png` });

  await page.getByPlaceholder('Search 5 fields').fill('vendor');
  await expect(page.getByTestId('fields-table').locator('tbody tr')).toHaveCount(1);
  await page.getByPlaceholder('Search 5 fields').fill('');

  await page.getByTestId('fields-table').locator('tbody tr').first().hover();
  await page.getByRole('button', { name: 'Copy Invoice number' }).click();
  await expectToastAtTop(page, 'Invoice number copied');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('INV-2041');

  await page.getByRole('tab', { name: /Tables/ }).click();
  await expect(page.getByTestId('data-table')).toHaveCount(1);
  await expect(page.getByTestId('data-table')).toContainText('Dashboard build');
  await page.screenshot({ path: `${SHOTS}/05-result-tables.png` });

  await page.getByRole('tab', { name: 'JSON' }).click();
  await expect(page.locator('pre')).toContainText('"key_value_pairs"');
});

test('file extraction and exports (xlsx with a slash in the sheet name, csv, json)', async ({ page }) => {
  await signIn(page);
  await page.getByTestId('file-input').setInputFiles({ name: 'invoice-2041.txt', mimeType: 'text/plain', buffer: Buffer.from('Invoice INV-2041') });
  await expect(page.getByTestId('selected-file')).toContainText('invoice-2041.txt');
  await page.keyboard.press('Control+Enter');
  await expect(page.getByTestId('result')).toBeVisible({ timeout: 20000 });

  for (const [label, ext] of [['Excel (.xlsx)', 'xlsx'], ['CSV (.csv)', 'csv'], ['JSON (.json)', 'json']]) {
    await page.getByTestId('export-button').click();
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: label }).click()]);
    expect(dl.suggestedFilename()).toBe(`invoice-2041.${ext}`);
    const path = await dl.path();
    expect(fs.statSync(path).size).toBeGreaterThan(100);
    if (ext === 'csv') expect(fs.readFileSync(path, 'utf8')).toContain('Northwind Traders');
  }
  await expectToastAtTop(page, 'downloaded');
  await expect(page.getByText('This session')).toBeVisible();
});

test('unsupported and oversized files show a top toast, no request', async ({ page }) => {
  await signIn(page);
  await page.getByTestId('file-input').setInputFiles({ name: 'setup.exe', mimeType: 'application/octet-stream', buffer: Buffer.from('MZ') });
  await expectToastAtTop(page, '.exe files are not supported');
  await page.screenshot({ path: `${SHOTS}/06-toast-error.png` });
  await page.getByTestId('file-input').setInputFiles({ name: 'huge.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(31 * 1024 * 1024, 1) });
  await expectToastAtTop(page, 'larger than 30 MB');
  await expect(page.getByTestId('selected-file')).toHaveCount(0);
});

test('no data and model failure are handled', async ({ page }) => {
  await signIn(page);
  await page.getByRole('tab', { name: 'Text' }).click();
  await page.getByTestId('text-input').fill('nothing here');
  await page.getByTestId('extract-button').click();
  await expect(page.getByText('No data found')).toBeVisible({ timeout: 20000 });
  await page.screenshot({ path: `${SHOTS}/07-no-data.png` });

  await page.getByTestId('text-input').fill('fail-model');
  await page.getByTestId('extract-button').click();
  await expectToastAtTop(page, 'Extraction failed');
  await expect(page.locator('[data-toast]').filter({ hasText: 'AI service' })).toBeVisible();
});

test('empty composer warns instead of sending', async ({ page }) => {
  await signIn(page);
  await page.getByTestId('extract-button').click();
  await expectToastAtTop(page, 'Choose a file first');
});

test('sign out returns to the login screen', async ({ page }) => {
  await signIn(page);
  await page.getByTestId('account-button').click();
  await page.getByTestId('sign-out').click();
  await expect(page.getByRole('heading', { name: 'Welcome' })).toBeVisible();
  await expectToastAtTop(page, 'Signed out');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Welcome' })).toBeVisible();
});

test('mobile: no sideways scroll on login and workspace', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${SHOTS}/08-mobile-login.png` });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await page.getByTestId('dev-login').click();
  await expect(page.getByTestId('loader')).toBeHidden({ timeout: 8000 });
  await page.getByRole('tab', { name: 'Text' }).click();
  await page.getByTestId('text-input').fill('invoice');
  await page.getByTestId('extract-button').click();
  await expect(page.getByTestId('result')).toBeVisible({ timeout: 20000 });
  await page.getByTestId('result').scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${SHOTS}/09-mobile-result.png`, fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});
