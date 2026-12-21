import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';

const legacyPath = new URL('../public/buc111-legacy.html', import.meta.url);
const readerPath = new URL('../src/components/MaterialReader.jsx', import.meta.url);
const coursesPath = new URL('../src/data/courses.js', import.meta.url);

test('BUC111 uses the checksum-pinned Supabase course file and respects archive status', () => {
  assert.equal(existsSync(legacyPath), false);
  const reader = readFileSync(readerPath, 'utf8');
  const edge = readFileSync(new URL('../supabase/functions/course-material/index.ts',import.meta.url),'utf8');
  assert.match(reader, /functions\/v1\/course-material/);
  assert.match(edge, /2b984e7dfebb72ad1b639b7f31064fa4d18051d2e4b885a7a1880cc09b479fda/);
  assert.match(edge, /"archived",false/);
});

test('ECO101 is configured as an independent study workspace', () => {
  const courses = readFileSync(coursesPath, 'utf8');
  assert.match(courses, /Principles of Economics/);
  assert.match(courses, /Demand: movement versus shift/);
  assert.match(courses, /Market equilibrium/);
});
