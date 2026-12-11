import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ acceptDownloads: true });
const base = process.env.STUDIO_TEST_URL || 'http://127.0.0.1:4173';
const consoleErrors = [];
page.on('pageerror', (error) => consoleErrors.push(error.message));
await page.route('**/rest/v1/cms_public_subjects?*', (route) => route.fulfill({ json: [] }));

try {
  const target = new URL(base);
  if (process.env.STUDIO_TEST_URL) target.searchParams.set('rev', process.env.GITHUB_SHA);
  await page.goto(target.href);
  await page.getByRole('button', { name: /Control panel/ }).click();
  await page.getByRole('heading', { name: 'Administrator sign-in' }).waitFor();
  assert.equal(await page.getByLabel('Email address').count(), 1);
  assert.equal(await page.locator('input[type=password]').count(), 0);

  let verification;
  await page.route('**/auth/v1/token?grant_type=pkce', async (route) => {
    verification = route.request().postDataJSON();
    await route.fulfill({ json: { access_token: 'fixture', refresh_token: 'refresh', expires_in: 3600 } });
  });
  await page.route('**/functions/v1/content-publish', (route) => {
    const { action } = route.request().postDataJSON();
    return route.fulfill({ json: {
      send_sign_in: { ok: true },
      session: { email: 'owner@example.com' },
      load_catalog: { subjects: [] },
      load_draft: { draft: null },
    }[action] });
  });
  await page.getByLabel('Email address').fill('owner@example.com');
  await page.getByRole('button', { name: 'Send sign-in link' }).click();
  await page.getByText(/Check your email/).waitFor();
  await page.getByText('Sign-in link opened localhost', { exact: true }).click();
  const address = page.getByLabel('Address from the error page');
  await address.fill('https://example.com/?code=invalid-origin');
  await page.getByRole('button', { name: 'Complete sign-in' }).click();
  await page.getByRole('alert').waitFor();
  assert.equal(verification, undefined);
  await address.fill('http://localhost:3000/?code=fixture-code');
  await page.getByRole('button', { name: 'Complete sign-in' }).click();
  await page.getByRole('button', { name: 'Publish catalog' }).waitFor();
  assert.equal(verification.auth_code, 'fixture-code');
  assert.match(verification.code_verifier, /^[a-zA-Z0-9_-]{43}$/);

  const start = page.context().pages().length;
  await page.getByRole('button', { name: 'Documents' }).click();
  const document = page.getByRole('textbox', { name: 'Document body' });
  await document.click();
  await document.pressSequentially('Week one study notes');
  assert.match(await document.textContent(), /Week one study notes/);
  await page.getByRole('button', { name: 'Save workspace' }).click();
  await page.getByText('Saved on this device.').waitFor();
  const snapshot = await page.evaluate(() => new Promise((resolve, reject) => {
    const open = indexedDB.open('ag-study-studio-editors', 1);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const record = db.transaction('workspaces').objectStore('workspaces').get('word');
      record.onsuccess = () => { resolve(record.result); db.close(); };
      record.onerror = () => reject(record.error);
    };
  }));
  assert.match(String(snapshot), /Week one study notes/);
  await page.reload();
  await page.getByRole('textbox', { name: 'Document body' }).waitFor();
  assert.match(await page.getByRole('textbox', { name: 'Document body' }).textContent(), /Week one study notes/);

  for (const [label, region, key] of [
    ['Presentations', 'Presentation editor', 'powerpoint'],
    ['Spreadsheets', 'Spreadsheet editor', 'excel'],
    ['Design canvas', 'Design editor', 'canva'],
  ]) {
    await page.getByRole('link', { name: label, exact: true }).click();
    const workspace = page.getByRole('region', { name: region });
    await workspace.waitFor();
    const save = workspace.getByRole('button', { name: 'Save workspace' });
    await save.click({ timeout: 40000 });
    await workspace.getByText('Saved on this device.').waitFor();
    assert.equal(new URL(page.url()).searchParams.get('studio'), key);
    assert.equal(await workspace.getByRole('button', { name: /download/i }).count(), 0);
  }
  assert.equal(page.context().pages().length, start);
  assert.deepEqual(consoleErrors, []);
} catch (error) {
  console.error('Studio smoke test failed', page.url(), consoleErrors, (await page.locator('main').innerText().catch(() => '')).slice(0, 3000));
  throw error;
} finally {
  await browser.close();
}
