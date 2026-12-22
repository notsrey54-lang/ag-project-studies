import { getSupabaseConfig } from './supabaseClient.js';

const supportedImage = new Set(['image/jpeg', 'image/png', 'image/webp']);

function safePublicAsset(value) {
  if (typeof value === 'string' && value.length <= 1500100 && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(value)) return value;
  try {
    const url = new URL(value);
    const project = new URL(getSupabaseConfig().url);
    return url.origin === project.origin && url.pathname.startsWith('/storage/v1/object/public/ag-study-assets/studio/')
      && !url.username && !url.password ? url.href : '';
  } catch {
    return '';
  }
}

export function readBranding(subject) {
  const branding = subject?.metadata?.branding || {};
  return {
    name: typeof branding.name === 'string' ? branding.name.slice(0, 64) : '',
    accent: /^#[a-fA-F0-9]{6}$/.test(branding.accent) ? branding.accent : '',
    logo: safePublicAsset(branding.logo),
    picture: safePublicAsset(branding.picture),
    background: safePublicAsset(branding.background),
  };
}

export async function brandingAsset(file) {
  if (!supportedImage.has(file.type) || file.size > 5_000_000) {
    throw new Error('Choose a PNG, JPG or WebP image under 5 MB.');
  }
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error('The selected image could not be decoded.'); });
  const canvas = document.createElement('canvas');
  try {
    const ratio = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
    canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const compressed = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', 0.88));
    if (!compressed || compressed.size > 3_000_000) throw new Error('Choose an image with smaller dimensions.');
    const data = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(',')[1]);
      reader.onerror = () => reject(new Error('The image could not be read.'));
      reader.readAsDataURL(compressed);
    });
    return { data, contentType: compressed.type, fileName: compressed.type === 'image/webp' ? 'branding.webp' : 'branding.png' };
  } finally {
    bitmap.close();
  }
}
