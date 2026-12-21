import test from 'node:test';
import assert from 'node:assert/strict';
import { captureLegacyRecords, archiveLegacyRecord, sha256 } from '../src/lib/legacyMigration.mjs';

const user = '12345678-1234-1234-1234-123456789abc';
const storage = { getItem(key) {
  return key === 'ag-project-study-profile' ? '{"version":1,"notes":{"test":"مرحبا"}}' : null;
} };

test('capture preserves raw local data and editor binary snapshots; excludes admin by default', async () => {
  const records = await captureLegacyRecords({ storage, readWorkspace: async tool =>
    tool === 'powerpoint' ? new Blob([Uint8Array.of(0, 255, 11)]) : undefined });
  assert.equal(records.length, 7);
  assert.equal(records.find(r => r.source === 'profile').status, 'captured');
  assert.equal(records.find(r => r.source === 'editor-powerpoint').status, 'captured');
  assert.equal(records.find(r => r.source === 'editor-excel').status, 'absent');
  const payload = JSON.parse(new TextDecoder().decode(records.find(r => r.source === 'editor-powerpoint').bytes));
  assert.equal(payload.value[2], 'AP8L');
  const profile = JSON.parse(new TextDecoder().decode(records.find(r => r.source === 'profile').bytes));
  assert.equal(profile.value[1], storage.getItem('ag-project-study-profile'));
  assert.ok(!records.some(r => r.source === 'admin-draft'));
});

test('records failures rather than silently reporting blank data', async () => {
  const records = await captureLegacyRecords({
    storage: { getItem() { throw new Error('denied'); } },
    readWorkspace: async () => new Map([['not-supported', 1]])
  });
  assert.ok(records.every(r => r.status === 'blocked'));
});

test('verified archive is content-addressed and rejects altered bytes', async () => {
  const record = { source: 'profile', status: 'captured', bytes: Uint8Array.of(4, 8, 12) };
  const objects = new Map();
  const receipts = [];
  const transport = { upload: async (path, bytes) => { if (!objects.has(path)) objects.set(path, bytes.slice()); },
    download: async path => objects.get(path), receipt: async value => receipts.push(value) };
  const result = await archiveLegacyRecord({ record, userId: user, ...transport });
  assert.equal(result.checksum, await sha256(record.bytes));
  assert.ok(result.object_path.startsWith(user + '/profile/'));
  await archiveLegacyRecord({ record, userId: user, ...transport });
  assert.equal(objects.size, 1);
  await assert.rejects(archiveLegacyRecord({ record, userId: user, ...transport,
    download: async () => Uint8Array.of(1, 2, 3) }), /verification failed/);
  assert.equal(receipts.length, 2);
});
