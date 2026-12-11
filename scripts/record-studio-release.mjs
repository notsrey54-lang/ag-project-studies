import { writeFile } from 'node:fs/promises';

if (process.env.COMMIT_REF) {
  await writeFile('dist/studio-release.json', JSON.stringify({ commit: process.env.COMMIT_REF }) + '\n');
}
