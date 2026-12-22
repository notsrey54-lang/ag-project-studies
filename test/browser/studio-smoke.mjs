import { officeTemplate } from '../../src/studio/officeTemplates.mjs';
import { createHash } from 'node:crypto';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const browser = await chromium.launch({ headless:true, channel:process.env.STUDIO_BROWSER || undefined });
const page = await browser.newPage({ acceptDownloads: false });
const base = process.env.STUDIO_TEST_URL || 'http://127.0.0.1:4173';
const consoleErrors = [];
const downloads=[];
page.on('download',item => downloads.push(item.suggestedFilename()));
page.on('dialog',dialog => dialog.accept());
const logControls = async region => {
  const names=await region.locator('button,[role=button],canvas,[contenteditable=true],textarea').evaluateAll(elements =>
    elements.filter(el => el.getBoundingClientRect().width).map(el =>
      (el.getAttribute('aria-label')||el.title||el.innerText?.slice(0,35)||el.nodeName)+'@'+el.nodeName));
  console.log('Editor controls',names.slice(0,70).join('|').slice(0,1400));
};
page.on('pageerror', (error) => consoleErrors.push(error.message));

const digest = data => createHash('sha256').update(data).digest('hex');
const cloud = new Map();
const legacy = [];
const real = process.env.STUDIO_LIVE_WRITE === 'once';
const failed = [];
let logged = false;
page.on('request', req => {
  if (/\/\.netlify\/(functions|identity)/.test(req.url())) legacy.push(req.url());
  if (real && !logged && req.headers()['x-study-device']) {
    logged = true;
    console.log('Synthetic workspace identifier',digest(req.headers()['x-study-device']));
  }
});
page.on('response', res => {
  if (res.url().includes('/functions/v1/study-data') && !res.ok()) failed.push([res.status(),new URL(res.url()).searchParams.get('slot')]);
});
if (!real) {
  await page.route('**/rest/v1/cms_public_subjects?*', route => route.fulfill({json:[{
    document:{ id:'ECO101',code:'ECO101',name:'Economics',modules:[{id:'one',title:'Week one'}] },
  }]}));
  await page.route('**/functions/v1/study-data?*', async route => {
    const req=route.request(), query=new URL(req.url()).searchParams;
    const key=query.get('slot');
    const device=req.headers()['x-study-device'];
    const account = req.headers().authorization === 'Bearer study-fixture';
    if (!account) assert.match(device,/^[a-f0-9]{64}$/);
    else assert.equal(device,undefined);
    const id=(account ? 'account' : device)+'-'+key;
    if (key==='index') return route.fulfill({json:{items:account ? [{kind:'theme'}] : []}});
    const row=cloud.get(id);
    if (req.method()==='GET') {
      if (!row) return route.fulfill({status:204});
      return route.fulfill({body:row.body,headers:{
        'access-control-expose-headers':'x-study-revision,x-study-checksum',
        'x-study-revision':String(row.revision),'x-study-checksum':row.checksum,
      }});
    }
    const body=req.postDataBuffer();
    if (!account) assert.match(body.toString(),/^v1\./);
    else assert.doesNotThrow(() => JSON.parse(body.toString()));
    if (Number(query.get('revision'))!==(row?.revision||0)) return route.fulfill({status:409,json:{error:'Conflict'}});
    const revision=(row?.revision||0)+1,checksum=digest(body);
    cloud.set(id,{body,revision,checksum});
    return route.fulfill({json:{revision,checksum}});
  });
}
await page.addInitScript(() => {
  if (!localStorage.getItem('ag-project-study-profile')) {
    localStorage.setItem('ag-project-study-profile',JSON.stringify({version:1,notes:{ECO101:'Existing browser note'}}));
    localStorage.setItem('ag-study-gpa-plan-v1',JSON.stringify({version:1,terms:[{id:'A',name:'Original term',courses:[]}]}));
  }
});
try {
  const target = new URL(base);
  if (process.env.STUDIO_TEST_URL) target.searchParams.set('rev', process.env.GITHUB_SHA);
  // Simulate a returning browser with a pre-migration IndexedDB document.
  await page.route('**/__studio_fixture__', route => route.fulfill({contentType:'text/html',body:'<!doctype html><title>Fixture</title>'}));
  await page.goto(new URL('/__studio_fixture__',base).href);
  await page.evaluate(() => new Promise((resolve,reject) => {
    const open=indexedDB.open('ag-study-studio-editors',1);
    open.onupgradeneeded=() => open.result.createObjectStore('workspaces');
    open.onerror=() => reject(open.error);
    open.onsuccess=() => {
      const db=open.result;
      const tx=db.transaction('workspaces','readwrite');
      tx.objectStore('workspaces').put('<p>Original browser document</p>','word');
      tx.oncomplete=() => { db.close(); resolve(); };
      tx.onabort=() => reject(tx.error);
    };
  }));
  await page.goto(target.href);
  await page.getByText('Connected to Supabase',{exact:true}).waitFor({timeout:45000});
  if (real) console.log('Test scope digest',digest(await page.evaluate(() => JSON.parse(localStorage.getItem('ag-private-workspace-v1')).device)));
  assert.equal(await page.getByRole('button',{name:/Continue with BUC111/}).count(),0);
  await page.getByRole('button',{name:'Continue with ECO101'}).click();
  const note=page.getByLabel('Notes for ECO101');
  assert.equal(await note.inputValue(),'Existing browser note');
  await note.fill('Saved in Supabase');
  await page.locator('.module-check').first().click();
  await page.locator('.bookmark-button').first().click();
  await page.locator('.notes-tool__saved').filter({hasText:'Saved to Supabase'}).waitFor({timeout:60000});
  await page.reload();
  await page.getByRole('button',{name:'Continue with ECO101'}).click();
  await note.waitFor();
  assert.equal(await note.inputValue(),'Saved in Supabase');
  assert.equal(await page.locator('.module-check').first().getAttribute('aria-pressed'),'true');
  assert.equal(await page.locator('.bookmark-button').first().getAttribute('aria-pressed'),'true');
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('ag-project-study-profile')).notes.ECO101),'Existing browser note');
  await page.getByRole('button',{name:/GPA Calculator/}).click();
  await page.locator('input[value="Original term"]').waitFor();
  await page.getByRole('button',{name:/Add term/}).click();
  await page.locator('.gpa-footnote').filter({hasText:'Saved to Supabase'}).waitFor({timeout:60000});
  await page.reload();
  await page.getByRole('button',{name:/GPA Calculator/}).click();
  await page.locator('input[value="Term 2"]').waitFor();
  await page.getByRole('button',{name:'Use dark view'}).click();
  await page.locator('.sync-card').getByText('Saved to Supabase',{exact:true}).waitFor({timeout:60000});
  await page.reload();
  await page.getByRole('button',{name:'Use light view'}).waitFor();
  console.log('Progress, note, bookmark, GPA, theme and preserved import passed');
  await page.getByRole('button', { name: /Control panel/ }).click();
  await page.getByRole('heading', { name: 'Administrator sign-in' }).waitFor();
  assert.equal(await page.getByLabel('Email address').count(), 1);
  assert.equal(await page.locator('input[type=password]').count(), 0);

  let verification, autosave;
  await page.route('**/auth/v1/token?grant_type=pkce', async (route) => {
    verification = route.request().postDataJSON();
    await route.fulfill({ json: { access_token: 'fixture', refresh_token: 'refresh', expires_in: 3600 } });
  });
  await page.route('**/functions/v1/content-publish', (route) => {
    const { action } = route.request().postDataJSON();
    if(action==='save_draft') {
      autosave=route.request().postDataJSON();
      return route.fulfill({json:{draft:{version:1,document:autosave.document}}});
    }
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

  await page.getByRole('button',{name:'Add subject',exact:true}).click();
  await page.getByText('Recovery copy saved to Supabase.',{exact:true}).waitFor({timeout:15000});
  assert.match(autosave.draftKey,/^autosave-[a-f0-9]{64}$/);
  assert.equal(autosave.checkpoint,false);
  assert.equal(autosave.document.subjects.length,1);
  console.log('Admin PKCE and draft recovery passed with simulated admin responses');

  const start = page.context().pages().length;
  await page.getByRole('button', { name: 'Documents' }).click();
  const document = page.getByRole('textbox', { name: 'Document body' });
  await document.waitFor({timeout:60000});
  assert.match(await document.textContent(), /Original browser document/);
  await document.click();
  await document.press('End');
  await document.pressSequentially('Week one study notes');
  assert.match(await document.textContent(), /Week one study notes/);
  await page.getByRole('button', { name: 'Save workspace' }).click();
  await page.getByText('Saved to Supabase.', {exact:true}).waitFor({timeout:60000});
  await page.reload();
  await page.getByRole('textbox', { name: 'Document body' }).waitFor();
  assert.match(await page.getByRole('textbox', { name: 'Document body' }).textContent(), /Week one study notes/);
  const original = await page.evaluate(() => new Promise((resolve,reject) => {
    const open=indexedDB.open('ag-study-studio-editors',1);
    open.onsuccess=() => {
      const db=open.result;
      const read=db.transaction('workspaces').objectStore('workspaces').get('word');
      read.onsuccess=() => { db.close(); resolve(read.result); };
      read.onerror=() => reject(read.error);
    };
  }));
  assert.equal(original,'<p>Original browser document</p>');
  console.log('Original IndexedDB file preserved and cloud document reopened');

  const nativeDoc = page.getByRole('region',{name:'Document editor'});
  await page.getByLabel('Choose DOCX').setInputFiles({
    name:'Research.docx', mimeType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    buffer:Buffer.from(officeTemplate('docx','research')),
  });
  await page.getByText('Research.docx',{exact:true}).waitFor();
  await nativeDoc.getByRole('button',{name:'Save workspace'}).click({timeout:60000});
  await nativeDoc.getByText('Saved to Supabase.',{exact:true}).waitFor({timeout:45000});
  await logControls(nativeDoc);
  await nativeDoc.getByText('File',{exact:true}).first().click({timeout:6000});
  console.log('Document menu',await page.getByRole('menuitem').allTextContents());
  await page.keyboard.press('Escape');
  await page.reload();
  await page.getByText('Research.docx',{exact:true}).waitFor({timeout:60000});
  await nativeDoc.getByRole('button',{name:'Save workspace'}).click({timeout:60000});
  await nativeDoc.getByText('Saved to Supabase.',{exact:true}).waitFor({timeout:45000});
  await page.getByRole('button',{name:'Previous workspace'}).click();
  await page.getByRole('textbox',{name:'Document body'}).waitFor();
  assert.match(await page.getByRole('textbox',{name:'Document body'}).textContent(), /Week one study notes/);
  console.log('Imported DOCX reopened and earlier rich text preserved');

  for (const [label, region, key] of [
    ['Presentations', 'Presentation editor', 'powerpoint'],
    ['Spreadsheets', 'Spreadsheet editor', 'excel'],
    ['Design canvas', 'Design editor', 'canva'],
  ]) {
    await page.getByRole('link', { name: label, exact: true }).click();
    const workspace = page.getByRole('region', { name: region });
    await workspace.waitFor();
    const save = workspace.getByRole('button', { name: 'Save workspace' });
    await page.waitForFunction(() => !!document.querySelector('main .embedded-ribbon__save:enabled'),null,{timeout:60000});
    if (key==='powerpoint') {
      await workspace.locator('button[aria-label="New slide"],button[title="New slide"],button[title="Add slide"],button[aria-label="Add slide"]').first().click({timeout:8000});
      await workspace.locator('button[aria-label*="of 2"],button[title*="of 2"]').first().waitFor({timeout:8000});
    }
    if (key==='excel') {
      await logControls(workspace);
      const grid=await workspace.locator('canvas').evaluateAll(els => els.map(el => el.getBoundingClientRect().toJSON())
        .sort((a,b)=>b.width*b.height-a.width*a.height)[0]);
      await page.mouse.click(grid.x+68,grid.y+37);
      await page.keyboard.press('Control+Home');
      await page.keyboard.type('StudyCell77');
      await page.keyboard.press('Enter');
      await workspace.getByText(/A1, .*StudyCell77/i).or(workspace.locator('[aria-label^="A1"][aria-label*="StudyCell77"]')).first().waitFor({state:'attached',timeout:10000});
    }
    if (key==='canva') {
      const drawing=workspace.locator('canvas').last();
      await drawing.scrollIntoViewIfNeeded();
      const box=await drawing.boundingBox();
      await page.keyboard.press('r');
      await page.mouse.move(box.x+box.width*.4,box.y+box.height*.4);
      await page.mouse.down();
      await page.mouse.move(box.x+box.width*.65,box.y+box.height*.7,{steps:8});
      await page.mouse.up();
      await page.keyboard.press('Escape');
    }
    await save.click({ timeout: 40000 });
    await workspace.getByText('Saved to Supabase.', {exact:true}).waitFor({timeout:60000});
    await logControls(workspace);
    assert.equal(new URL(page.url()).searchParams.get('studio'), key);
    assert.equal(await workspace.getByRole('button', { name: /download/i }).count(), 0);
  }
  for (const [label, region] of [['Presentations','Presentation editor'],['Spreadsheets','Spreadsheet editor'],['Design canvas','Design editor']]) {
    await page.getByRole('link',{name:label,exact:true}).click();
    const workspace=page.getByRole('region',{name:region});
    await workspace.waitFor({ timeout:60000 });
    if (region==='Presentation editor') await workspace.locator('button[aria-label*="of 2"],button[title*="of 2"]').first().waitFor({timeout:15000});
    if (region==='Spreadsheet editor') await workspace.getByText(/A1, .*StudyCell77/i).or(workspace.locator('[aria-label^="A1"][aria-label*="StudyCell77"]')).first().waitFor({state:'attached',timeout:15000});
    await workspace.getByRole('button',{name:'Save workspace'}).click({ timeout:60000 });
    await workspace.getByText('Saved to Supabase.', {exact:true}).waitFor({timeout:60000});
    console.log(label, 'reopened and saved again');
  }
  if (!real) assert.equal(cloud.size,7);
  // Test the email flow in a controlled browser without sending mail.
  if (!real) {
    let challenge;
    const user = { email:'student@example.com',id:'51def7b7-b71c-43ed-8c7a-e98c3b6c2b9b', email_confirmed_at:'2026-01-01T00:00:00Z' };
    await page.route('**/auth/v1/otp?*',route => {
      challenge=route.request().postDataJSON().code_challenge;
      return route.fulfill({json:{}});
    });
    await page.route('**/auth/v1/token?grant_type=pkce',route => {
      const {code_verifier,auth_code}=route.request().postDataJSON();
      assert.equal(createHash('sha256').update(code_verifier).digest('base64url'),challenge);
      assert.equal(auth_code,'student-code');
      return route.fulfill({json:{user,access_token:'study-fixture',refresh_token:'study-refresh',expires_in:3600}});
    });
    await page.getByRole('button',{name:'Sign in to sync devices'}).click();
    await page.getByLabel('Study email').fill(user.email);
    await page.getByRole('button',{name:'Email me a sign-in link'}).click();
    await page.getByText('Link opened a localhost page?').click();
    await page.getByLabel('Sign-in address').fill('http://localhost:3000/?code=student-code');
    await page.getByRole('button',{name:'Finish signing in'}).click();
    await page.getByRole('button',{name:'Manage account'}).click();
    await page.getByRole('button',{name:'Copy guest work'}).click();
    await page.getByText(/6 copied. 1 existing items kept/).waitFor({timeout:20000});
    assert.equal(cloud.size,13);
    assert.ok(!cloud.has('account-theme'));
    assert.equal(JSON.parse(cloud.get('account-profile').body.toString()).notes.ECO101,'Saved in Supabase');
    await page.getByRole('button',{name:'Open synced workspace'}).click();
    await page.getByRole('link',{name:'Documents',exact:true}).click();
    await page.getByText('Research.docx',{exact:true}).waitFor();
    console.log('Learner PKCE, explicit copy, occupied slot protection and account document reopen passed with simulated Auth');
  }
  assert.deepEqual(downloads,[]);
  assert.deepEqual(legacy,[]);
  assert.deepEqual(failed,[]);
  console.log('No Netlify API traffic. All four editors passed.');
  assert.equal(page.context().pages().length, start);
  assert.deepEqual(consoleErrors, []);
} catch (error) {
  console.error('Studio smoke test failed',await page.locator('main [role=status],main [role=alert]').allInnerTexts(), page.url(), consoleErrors,failed,await page.locator('.study-notice').allInnerTexts(), (await page.locator('main').innerText().catch(() => '')).slice(0, 3000));
  throw error;
} finally {
  await browser.close();
}
