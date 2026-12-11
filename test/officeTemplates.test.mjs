import test from 'node:test';
import assert from 'node:assert/strict';
import { officeTemplate, officeTemplates } from '../src/studio/officeTemplates.mjs';

function unzipStored(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const parts = new Map();
  let offset = 0;
  while (view.getUint32(offset, true) === 0x04034b50) {
    const length = view.getUint32(offset + 18, true);
    const nameLength = view.getUint16(offset + 26, true);
    const nameStart = offset + 30;
    const body = nameStart + nameLength;
    const decoder = new TextDecoder();
    parts.set(decoder.decode(bytes.subarray(nameStart, body)), decoder.decode(bytes.subarray(body, body + length)));
    offset = body + length;
  }
  assert.equal(view.getUint32(offset, true), 0x02014b50);
  assert.equal(view.getUint32(bytes.length - 22, true), 0x06054b50);
  assert.equal(view.getUint16(bytes.length - 12, true), parts.size);
  return parts;
}

test('document templates contain editable Word paragraphs', () => {
  for (const { id } of officeTemplates.docx) {
    const parts = unzipStored(officeTemplate('docx', id));
    assert.match(parts.get('[Content_Types].xml'), /wordprocessingml.document.main/);
    assert.match(parts.get('word/document.xml'), /<w:body><w:p>/);
  }
  assert.match(unzipStored(officeTemplate('docx', 'research')).get('word/document.xml'), /Methodology/);
});

test('slide templates contain decks with editable slide text and relationships', () => {
  for (const { id } of officeTemplates.pptx) {
    const parts = unzipStored(officeTemplate('pptx', id));
    const count = [...parts.keys()].filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name)).length;
    assert.equal(count, { blank: 1, seminar: 5, defense: 6 }[id]);
    assert.ok(parts.has('ppt/slideMasters/slideMaster1.xml'));
    assert.ok(parts.has('ppt/slideLayouts/slideLayout1.xml'));
    assert.ok(parts.has('ppt/theme/theme1.xml'));
  }
  assert.match(unzipStored(officeTemplate('pptx', 'defense')).get('ppt/slides/slide1.xml'), /<a:t>Project defense<\/a:t>/);
  assert.throws(() => officeTemplate('pptm', 'blank'));
});
