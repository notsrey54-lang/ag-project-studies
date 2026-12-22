import test from 'node:test';
import assert from 'node:assert/strict';
import { developmentRequest, readDevelopmentPublished, resetDevelopmentPublished } from '../src/lib/developmentControl.js';

test('public development drafts are isolated from shared catalog and old admin data',async()=>{
  const values=new Map([['ag-study-content-draft-v1','original private admin draft']]);
  const old=globalThis.localStorage;
  globalThis.localStorage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,String(value))};
  try {
    assert.equal(readDevelopmentPublished(),null);
    const document={subjects:[{id:'dev',name:'Synthetic development subject'}]};
    const first=await developmentRequest('save_draft',{document,baseVersion:0,checkpoint:true});
    assert.equal(first.draft.version,1);
    await assert.rejects(developmentRequest('save_draft',{document,baseVersion:0}),/changed/);
    await developmentRequest('publish',{content:document});
    assert.deepEqual(readDevelopmentPublished(),document.subjects);
    await assert.rejects(developmentRequest('load_catalog'),/not supported/);
    assert.equal(values.get('ag-study-content-draft-v1'),'original private admin draft');
    resetDevelopmentPublished();
    assert.equal(readDevelopmentPublished(),null);
    assert.deepEqual((await developmentRequest('load_draft')).draft.document,document);
  } finally {if(old===undefined)delete globalThis.localStorage;else globalThis.localStorage=old;}
});
