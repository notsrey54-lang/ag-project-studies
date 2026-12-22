import assert from 'node:assert/strict';
import { getSupabaseConfig } from '../src/lib/supabaseClient.js';

const site = 'https://ag-study-studioo.netlify.app';
const {url,publishableKey} = getSupabaseConfig();
const headers = {apikey:publishableKey};
const release = await (await fetch(site+'/studio-release.json?verify='+process.env.GITHUB_SHA)).json();
assert.equal(release.commit,process.env.GITHUB_SHA);
console.log('Published commit',release.commit);
for (const path of ['/.netlify/functions/auth?action=session','/.netlify/functions/study-data','/.netlify/identity/settings']) {
  const res=await fetch(site+path,{redirect:'manual'});
  console.log(path,res.status,res.headers.get('content-type'));
  assert.ok([404,410].includes(res.status),'Unexpected active route '+path);
}
const cms=await fetch(url+'/rest/v1/cms_public_subjects?select=code',{headers});
assert.ok(cms.ok);
console.log('Public subject count',(await cms.json()).length);
const auth=await fetch(url+'/auth/v1/settings',{headers});
assert.equal((await auth.json()).external.email,true);
const restricted=await fetch(url+'/functions/v1/study-data?slot=index',{headers});
assert.equal(restricted.status,401);
const office=await fetch(url+'/functions/v1/studio-office?action=status',{headers});
assert.ok(office.ok);
console.log('Optional external ONLYOFFICE configured:',(await office.json()).available);
