import { mkdtemp, readFile, writeFile, mkdir, cp, readdir, stat, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { brotliDecompressSync, gzipSync } from 'node:zlib';
import { build } from 'vite';

const output = resolve('dist');
const temp = await mkdtemp(join(tmpdir(),'ag-studio-vendor-'));
const source = join(temp,'office');
function run(cmd,args,cwd=temp) {
  const result=spawnSync(cmd,args,{cwd,stdio:'inherit'});
  if(result.status!==0) throw new Error(cmd+' failed');
}
async function patch(path,old,replacement) {
  const file=join(source,path), original=await readFile(file,'utf8');
  if(original.split(old).length!==2) throw new Error('Expected exactly one pinned source match: '+path);
  await writeFile(file,original.replace(old,replacement));
}
async function copyChecked(from,to) {
  const info=await stat(from);
  if(info.isDirectory()) {await mkdir(to,{recursive:true});for(const name of await readdir(from)) await copyChecked(join(from,name),join(to,name));return;}
  try {await stat(to);throw new Error('Editor static asset path conflicts with app: '+to);} catch(error){if(error.code!=='ENOENT')throw error;}
  await mkdir(resolve(to,'..'),{recursive:true});await cp(from,to);
}
try {
  run('git',['clone','--depth','1','--branch','v0.0.10','https://github.com/ranuts/document.git',source]);
  const ref=spawnSync('git',['rev-parse','HEAD'],{cwd:source,encoding:'utf8'}).stdout.trim();
  if(ref!=='9cc553603ab26b72f9800b97fc960d2cdedfb9f6')throw new Error('Office source pin changed');
  // Remove the unused AI entry and prevent the vendor service worker taking over Study Studio.
  await patch('index.ts',"import { createAgentEntry } from './lib/agent-entry';",'');
  await patch('index.ts','const agentEntry = createAgentEntry();','const agentEntry = { toggle() {} };');
  await patch('index.ts',"if ('serviceWorker' in navigator) {","if (false && 'serviceWorker' in navigator) {");
  await patch('lib/onlyoffice-editor.ts','download: true,','download: false,');
  await patch('lib/onlyoffice-editor.ts','print: true,','print: false,');
  // Netlify does not reliably support custom Content-Encoding. Serve gzip bytes and
  // decompress within the converter, only if browser transport has not already done so.
  const wasmDir='public/sdkjs/common/wasm/x2t/';
  const wasm=brotliDecompressSync(await readFile(join(source,wasmDir,'x2t.wasm.br')));
  await writeFile(join(source,wasmDir,'x2t.wasm.gz'),gzipSync(wasm,{level:9}));
  await rm(join(source,wasmDir,'x2t.wasm.br'));
  await patch(wasmDir+'x2t_helper.js','x2t.wasm.br','x2t.wasm.gz').catch(async()=>{
    const p=join(source,wasmDir,'x2t_helper.js');await writeFile(p,(await readFile(p,'utf8')).replaceAll('x2t.wasm.br','x2t.wasm.gz'));
  });
  await patch(wasmDir+'x2t.worker.js','x2t.wasm.br','x2t.wasm.gz');
  await patch(wasmDir+'x2t_helper.js','if (response.ok) return response;',`if (response.ok) return response.arrayBuffer().then(function(buffer) {
                    var data = new Uint8Array(buffer);
                    if (data[0] === 0 && data[1] === 97 && data[2] === 115 && data[3] === 109) return new Response(data, {headers:{'Content-Type':'application/wasm'}});
                    if (data[0] !== 31 || data[1] !== 139) throw new Error('Unexpected converter payload');
                    return new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip')), {headers:{'Content-Type':'application/wasm'}});
                });`);
  run('npx',['--yes','pnpm@11.4.0','install','--frozen-lockfile'],source);
  run('npx',['--yes','pnpm@11.4.0','exec','vite','build'],source);
  run('node',['bin/editor-csp.mjs','dist'],source);
  const vendor=join(source,'dist');
  for(const name of ['editor.html','assets','fonts','sdkjs','web-apps','libs','licenses','icons','ran-fonts','ranui','ran-tokens.css','app-tokens.css','theme-presentation.js','plugins.json','themes.json','meta.json','manifest.json','LICENSE','NOTICE','document_editor_service_worker.js']){
    try {await stat(join(vendor,name));} catch(error){if(error.code==='ENOENT')continue;throw error;}
    await copyChecked(join(vendor,name),join(output,name));
  }
  // Build Fabric into a self-contained browser module, not a live CDN dependency.
  const fabric=join(temp,'fabric');await mkdir(fabric);
  run('npm',['init','-y'],fabric);run('npm',['install','--save-exact','--ignore-scripts','--no-audit','--no-fund','fabric@7.4.0'],fabric);
  const entry=join(fabric,'entry.mjs');await writeFile(entry,"export { Canvas, Rect, Circle, Textbox, FabricImage } from 'fabric';");
  await build({configFile:false,root:fabric,build:{lib:{entry,formats:['es'],fileName:()=> 'fabric.mjs'},outDir:join(output,'studio-editor-assets'),emptyOutDir:false}});
  // Retain the MIT attribution from the distributed package.
  await copyChecked(join(fabric,'node_modules','fabric','LICENSE'),join(output,'studio-editor-assets','FABRIC-LICENSE'));
  const headers=join(output,'_headers');let prior='';try{prior=await readFile(headers,'utf8');}catch(error){if(error.code!=='ENOENT')throw error;}
  await writeFile(headers,prior+'\n/*\n  Cross-Origin-Opener-Policy: same-origin\n  Cross-Origin-Embedder-Policy: credentialless\n/editor.html\n  X-Frame-Options: SAMEORIGIN\n  Cache-Control: no-cache\n/sdkjs/common/wasm/x2t/x2t.wasm.gz\n  Content-Type: application/octet-stream\n');
  const report={totalBytes:0,large:[],directories:{}};
  async function measure(dir,relative=''){for(const name of await readdir(dir)){const p=join(dir,name), rel=relative?relative+'/'+name:name;const s=await stat(p);if(s.isDirectory())await measure(p,rel);else{report.totalBytes+=s.size;const group=rel.split('/')[0];report.directories[group]=(report.directories[group]||0)+s.size;if(s.size>10*1024*1024)report.large.push([rel,s.size]);}}}
  await measure(output); console.log('AG_STATIC_ASSET_REPORT',JSON.stringify(report));await writeFile(join(output,'studio-editor-footprint.json'),JSON.stringify(report));
} finally {await rm(temp,{recursive:true,force:true});}
