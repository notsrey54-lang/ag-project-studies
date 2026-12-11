import { cp } from 'node:fs/promises';

await cp('node_modules/@excalidraw/excalidraw/dist/prod/fonts', 'dist/studio-design-assets/fonts', { recursive: true });
