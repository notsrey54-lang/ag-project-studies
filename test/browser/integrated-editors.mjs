import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

const url=process.env.STUDIO_TEST_URL;
assert(url?.startsWith('https://deploy-preview-2--ag-study-studioo.netlify.app'), 'Use only the isolated editor preview.');
const browser=await chromium.launch({headless:true});
const context=await browser.newContext({viewport:{width:1440,height:950}});
const page=await context.newPage();
const failures=[];
page.on('download',()=>failures.push('Unexpected browser download'));
context.on('page',p=>{if(p!==page)failures.push('Unexpected new tab');});
const writes=[];
page.on('response',res=>{if(res.url().includes('/functions/v1/study-data')&&res.request().method()==='POST'&&res.ok())writes.push(res.url());});
async function open(tool, label) {
  await page.goto(url+'/?studio='+tool,{waitUntil:'domcontentloaded'});
  const region=page.getByRole('region',{name:label+' editor',exact:true});
  await region.waitFor({timeout:120000});
  return region;
}
async function ready() {
  await page.waitForFunction(()=>{
    function visit(w){try {const a=w.Asc?.editor;if(a?.isDocumentLoadComplete&&a?.isLoadFullApi)return true;}catch{}for(let i=0;i<w.frames.length;i++)if(visit(w.frames[i]))return true;return false;}
    return visit(window);
  },null,{timeout:150000});
}
async function focus() {
  const found=await page.evaluate(()=>{
    function visit(w){try{if(w.Asc?.editor?.isDocumentLoadComplete){w.document.getElementById('area_id')?.focus();return true;}}catch{}for(let i=0;i<w.frames.length;i++)if(visit(w.frames[i]))return true;return false;}
    return visit(window);
  });assert(found,'Office SDK did not receive focus.');
}
async function captureSave(region, marker, slot) {
  await page.evaluate(()=>{window.__agTestExport=null;window.addEventListener('message',async e=>{
    if(e.source!==document.querySelector('iframe[title$="editor"]')?.contentWindow||e.origin!==location.origin||e.data?.type!=='document:saved')return;
    const f=e.data.payload?.file;if(!f)return;const a=new Uint8Array(await f.arrayBuffer());let out='';for(let i=0;i<a.length;i+=8192)out+=String.fromCharCode(...a.subarray(i,i+8192));window.__agTestExport=btoa(out);
  });});
  const before=writes.length;
  await region.getByRole('button',{name:'Save workspace',exact:true}).click();
  await page.getByText('Saved to Supabase.',{exact:true}).waitFor({timeout:150000});
  await page.waitForFunction(()=>typeof window.__agTestExport==='string',{},{timeout:90000});
  const base64=await page.evaluate(()=>window.__agTestExport);
  const ok=execFileSync('python3',['-c',"import base64,io,sys,zipfile,xml.etree.ElementTree as ET; z=zipfile.ZipFile(io.BytesIO(base64.b64decode(sys.stdin.read()))); m=sys.argv[1]; print(any(m in ''.join(ET.fromstring(z.read(p)).itertext()) for p in z.namelist() if p.endswith('.xml'))) ",marker],{input:base64,encoding:'utf8'}).trim();
  assert.equal(ok,'True',slot+' export did not contain the keyboard edit');
  assert(writes.slice(before).some(s=>s.includes('slot=editor-'+slot)),'No successful Supabase storage write for '+slot);
}
try {
  for(const [slot,label,kind] of [['word','Word','word'],['powerpoint','PowerPoint','slide'],['excel','Excel','cell']]){
    const marker='AGStudio'+slot+' roundtrip';
    const region=await open(slot,label);
    await ready();await focus();
    if(kind==='cell'){await page.keyboard.press('Control+End');await page.keyboard.press('ArrowDown');await page.keyboard.type(marker,{delay:30});await page.keyboard.press('Enter');}
    else if(kind==='slide'){await page.keyboard.press('Tab');await page.keyboard.press('Enter');await page.keyboard.type(marker,{delay:30});await page.keyboard.press('Escape');}
    else {await page.keyboard.press('Control+Home');await page.keyboard.type(marker,{delay:30});}
    await page.getByText('Unsaved changes',{exact:true}).waitFor({timeout:30000});
    await captureSave(region,marker,slot);
    const reopened=await open(slot,label);await ready();
    await captureSave(reopened,marker,slot);
    console.log('VERIFIED_AG_STUDIO_OFFICE',slot);
  }
  const design=await open('canva','Design');
  await design.getByRole('button',{name:'Add text'}).waitFor();
  await design.getByRole('textbox',{name:'Design text'}).fill('AG Fabric test');
  await design.getByRole('button',{name:'Add text'}).click();
  await design.getByRole('button',{name:'Rectangle'}).click();
  const originalPixels=await design.locator('canvas.lower-canvas').evaluate(c=>c.toDataURL('image/png'));
  const before=writes.length;
  await design.getByRole('button',{name:'Save workspace'}).click();
  await page.getByText('Saved to Supabase.',{exact:true}).waitFor({timeout:90000});
  assert(writes.slice(before).some(s=>s.includes('slot=editor-canva')),'No successful Supabase canvas write');
  const restored=await open('canva','Design');
  await restored.getByRole('button',{name:'Add text'}).waitFor();
  await page.waitForFunction(()=>[...document.querySelectorAll('button')].some(b=>b.textContent==='Add text'&&!b.disabled));
  const reopenedPixels=await restored.locator('canvas.lower-canvas').evaluate(c=>c.toDataURL('image/png'));
  assert.equal(reopenedPixels,originalPixels,'Fabric design pixels changed after cloud reopen');
  await restored.getByRole('button',{name:'Save workspace'}).click();
  await page.getByText('Saved to Supabase.',{exact:true}).waitFor({timeout:90000});
  assert.equal(failures.length,0,failures.join('; '));
  console.log('VERIFIED_AG_STUDIO_FABRIC_SAVE_REOPEN');
} finally{await browser.close();}
