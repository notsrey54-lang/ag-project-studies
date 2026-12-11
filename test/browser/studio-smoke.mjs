import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ acceptDownloads: true });
const base = 'http://127.0.0.1:4173';
const consoleErrors = [];
page.on('pageerror', (error) => consoleErrors.push(error.message));
await page.route('**/rest/v1/cms_public_subjects?*', (route) => route.fulfill({ json: [] }));
await page.route('**/functions/v1/studio-office?action=status', (route) => route.fulfill({ json: { available: false } }));
await page.route('**/.netlify/functions/canva', (route) => route.fulfill({ json: { available: false, connected: false } }));

try {
  await page.goto(base);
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

  await page.getByRole('button', { name: 'Word documents' }).click();
  await page.getByRole('heading', { name: 'Word documents' }).waitFor();
  assert.equal(new URL(page.url()).searchParams.get('studio'), 'word');
  const docx = page.waitForEvent('download');
  await page.getByRole('article').filter({ hasText: 'Research report' }).getByRole('button', { name: 'Download' }).click();
  assert.equal((await docx).suggestedFilename(), 'Research report.docx');

  await page.getByRole('link', { name: 'PowerPoint slides' }).click();
  await page.getByRole('heading', { name: 'PowerPoint slides' }).waitFor();
  const pptx = page.waitForEvent('download');
  await page.getByRole('article').filter({ hasText: 'Project defense' }).getByRole('button', { name: 'Download' }).click();
  assert.equal((await pptx).suggestedFilename(), 'Project defense.pptx');

  await page.goto(`${base}/?studio=canva`);
  await page.getByRole('heading', { name: 'Canva designs' }).waitFor();
  const embed = page.getByLabel('Canva embed link');
  await embed.fill('https://example.com/design/Test/view');
  await page.getByRole('button', { name: 'Show preview' }).click();
  await page.getByRole('alert').waitFor();
  assert.match(await page.getByRole('alert').textContent(), /Paste the Canva view link/);
  assert.equal(await page.locator('iframe').count(), 0);
  await page.route('https://www.canva.com/**', (route) => route.fulfill({ body: 'Canva preview fixture' }));
  await embed.fill('https://www.canva.com/design/Test/ShareToken/view');
  await page.getByRole('button', { name: 'Show preview' }).click();
  const preview = page.getByTitle('Canva design preview');
  await preview.waitFor();
  assert.equal(await preview.getAttribute('src'), 'https://www.canva.com/design/Test/ShareToken/view?embed=');
  assert.deepEqual(consoleErrors, []);
} finally {
  await browser.close();
}
