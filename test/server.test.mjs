import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { encodeWorkspace, decodeWorkspace } from '../src/lib/legacyMigration.mjs';

test('Netlify deploy has no functions, Identity client, legacy API or embedded catalog', () => {
  const root = new URL('../',import.meta.url);
  assert.equal(existsSync(new URL('netlify/functions',root)),false);
  assert.doesNotMatch(readFileSync(new URL('netlify.toml',root),'utf8'),/functions|identity/i);
  for (const file of readdirSync(new URL('src/',root),{recursive:true}).filter(name => /\.m?jsx?$/.test(name))) {
    const src=readFileSync(new URL('src/'+file,root),'utf8');
    assert.doesNotMatch(src,/\.netlify\/(functions|identity)|netlifyIdentity|netlify-identity-widget|\/content\.json|\/data\/courses|SERVICE_ROLE_KEY/i,file);
  }
});
test('Four editor formats survive a storage round trip',async () => {
  const values = { word:'<p>Arabic عربي</p>', excel:{sheets:[{data:[1,null,undefined,-0,NaN]}]},
    powerpoint:new File([Uint8Array.of(0,2,255)],'demo.pptx',{type:'application/octet-stream',lastModified:1024}),
    canva:{elements:[],files:{image:new Uint8Array([0,233])},appState:{viewBackgroundColor:'#fff'}} };
  for (const [tool,value] of Object.entries(values)) {
    const raw=await encodeWorkspace(tool,value);
    const decoded=decodeWorkspace(tool,raw);
    if (value instanceof File) {
      assert.equal(value.name,decoded.name);
      assert.equal(value.lastModified,decoded.lastModified);
      assert.deepEqual(await decoded.arrayBuffer(), await value.arrayBuffer());
    } else assert.deepEqual(decoded,value);
    assert.equal(await encodeWorkspace(tool,decoded),raw);
    assert.throws(() => decodeWorkspace('unknown',raw));
  }
});
