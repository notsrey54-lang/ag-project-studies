import test from 'node:test';
import assert from 'node:assert/strict';
import { checkPackage, maxOfficeBytes } from '../src/studio/officePackage.mjs';
import { officeTemplates, officeTemplate } from '../src/studio/officeTemplates.mjs';
import { encodeWorkspace, decodeWorkspace } from '../src/lib/legacyMigration.mjs';

test('Native editor files keep their bytes and original classic workspace', async () => {
  for (const [tool,ext] of [['word','docx'],['powerpoint','pptx'],['excel','xlsx']]) {
    for (const template of officeTemplates[ext]) {
      const bytes=officeTemplate(ext,template.id);
      assert.equal(checkPackage(bytes,ext),bytes);
      const saved={format:'studio-office-v1',active:'native',native:bytes,classic:'Earlier document'};
      assert.deepEqual(decodeWorkspace(tool,await encodeWorkspace(tool,saved)),saved);
    }
  }
});

test('Reject truncated, mislabeled, encrypted and oversized documents before opening', () => {
  const bytes=officeTemplate('docx','blank');
  assert.throws(() => checkPackage(bytes,'xlsx'));
  assert.throws(() => checkPackage(bytes.slice(0,-1),'docx'));
  assert.throws(() => checkPackage(new Uint8Array(maxOfficeBytes+1),'docx'));
  const view=new DataView(bytes.buffer);
  const directory=view.getUint32(bytes.length-6,true);
  view.setUint16(directory+8,1,true);
  assert.throws(() => checkPackage(bytes,'docx'));
  view.setUint16(directory+8,0,true);
  view.setUint32(directory+24,100*1024*1024,true);
  assert.throws(() => checkPackage(bytes,'docx'));
});
