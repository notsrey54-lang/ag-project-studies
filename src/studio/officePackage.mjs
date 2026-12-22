// Bound the work before handing Office archives to the browser editor.
const mainPart = { docx:'word/document.xml', pptx:'ppt/presentation.xml', xlsx:'xl/workbook.xml' };
export const maxOfficeBytes = 10 * 1024 * 1024;

export function checkPackage(bytes, extension) {
  const invalid = () => { throw new Error('Choose a valid, unencrypted ' + extension.toUpperCase() + ' file.'); };
  if (!(bytes instanceof Uint8Array) || !Object.hasOwn(mainPart,extension) || bytes.length < 22) invalid();
  if (bytes.length > maxOfficeBytes) throw new Error('Choose an Office file up to 10 MB.');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const short = offset => view.getUint16(offset, true);
  const long = offset => view.getUint32(offset, true);
  let end = bytes.length - 22;
  while (end >= Math.max(0, bytes.length - 65557) && long(end) !== 0x06054b50) end--;
  if (end < Math.max(0, bytes.length - 65557) || end + 22 + short(end+20) !== bytes.length) invalid();
  const count = short(end+10);
  let position = long(end+16);
  if (short(end+4) || short(end+6) || short(end+8) !== count || count > 4096 || position + long(end+12) !== end) invalid();
  const decoder = new TextDecoder();
  const names = new Set();
  let size = 0;
  for (let i = 0; i < count; i++) {
    if (position + 46 > end || long(position) !== 0x02014b50 || (short(position+8)&1) ||
        ![0,8].includes(short(position+10))) invalid();
    const start = position + 46;
    const name = decoder.decode(bytes.subarray(start,start+short(position+28)));
    const offset = long(position+42);
    if (offset+30 > long(end+16) || long(offset) !== 0x04034b50 ||
        offset+30+short(offset+26)+short(offset+28)+long(position+20) > long(end+16) ||
        /(^\/|\\|(^|\/)\.\.(\/|$)|vbaProject\.bin$)/i.test(name) || names.has(name)) invalid();
    names.add(name);
    size += long(position+24);
    if (size > 64 * 1024 * 1024) throw new Error('This Office file is too large to expand safely.');
    position = start + short(position+28) + short(position+30) + short(position+32);
  }
  if (position !== end || !names.has('[Content_Types].xml') || !names.has(mainPart[extension])) invalid();
  return bytes;
}
