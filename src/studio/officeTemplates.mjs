const encoder = new TextEncoder();
const relationship = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';
const xmlHeader = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const contentTypeRoot = 'application/vnd.openxmlformats-officedocument.';
const rels = (items) => `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${items.map(([id, kind, target]) => `<Relationship Id="${id}" Type="${relationship}${kind}" Target="${target}"/>`).join('')}</Relationships>`;
const types = (items) => `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${items.map(([part, type]) => `<Override PartName="/${part}" ContentType="${contentTypeRoot}${type}"/>`).join('')}</Types>`;
const xmlEscape = (value) => value.replace(/[<>&"']/g, (char) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[char]);

export const officeTemplates = {
  docx: [
    { id: 'blank', label: 'Blank document' },
    { id: 'research', label: 'Research report' },
    { id: 'lab', label: 'Lab report' },
  ],
  xlsx: [{ id: 'blank', label: 'Blank workbook' }],
  pptx: [
    { id: 'blank', label: 'Blank presentation' },
    { id: 'seminar', label: 'Seminar presentation' },
    { id: 'defense', label: 'Project defense' },
  ],
};

function makeWord(id) {
  const sections = id === 'research' ? ['Research report', 'Abstract', 'Introduction', 'Methodology', 'Findings', 'Discussion', 'References'] :
    id === 'lab' ? ['Lab report', 'Objective', 'Materials', 'Procedure', 'Results', 'Analysis', 'Conclusion'] : [''];
  const paragraphs = sections.map((value, index) => `<w:p><w:r><w:rPr><w:b/><w:sz w:val="${index ? 28 : 48}"/></w:rPr><w:t>${xmlEscape(value)}</w:t></w:r></w:p><w:p/>`).join('');
  return {
    '[Content_Types].xml': types([['word/document.xml', 'wordprocessingml.document.main+xml']]),
    '_rels/.rels': rels([['rId1', 'officeDocument', 'word/document.xml']]),
    'word/document.xml': `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paragraphs}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`,
  };
}

const slideNamespace = `xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="${relationship.slice(0, -1)}" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"`;
const rootGroup = '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>';
const colors = 'accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" bg1="lt1" bg2="lt2" folHlink="folHlink" hlink="hlink" tx1="dk1" tx2="dk2"';
const themeColors = { dk1: '121C2B', lt1: 'FFFFFF', dk2: '31425B', lt2: 'F4F6FA', accent1: '2C537D', accent2: 'AD752B', accent3: '346C59', accent4: '655D92', accent5: '2F6777', accent6: '9F4646', hlink: '23579B', folHlink: '755285' };
const theme = `<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="AG Study Studio"><a:themeElements><a:clrScheme name="Studio">${Object.entries(themeColors).map(([name, rgb]) => `<a:${name}><a:srgbClr val="${rgb}"/></a:${name}>`).join('')}</a:clrScheme><a:fontScheme name="Office">${['majorFont', 'minorFont'].map((tag) => `<a:${tag}><a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/></a:${tag}>`).join('')}</a:fontScheme><a:fmtScheme name="Studio"><a:fillStyleLst>${'<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>'.repeat(3)}</a:fillStyleLst><a:lnStyleLst>${'<a:ln w="12700"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln>'.repeat(3)}</a:lnStyleLst><a:effectStyleLst>${'<a:effectStyle><a:effectLst/></a:effectStyle>'.repeat(3)}</a:effectStyleLst><a:bgFillStyleLst>${'<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>'.repeat(3)}</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`;
const titleBox = (value) => value ? `<p:sp><p:nvSpPr><p:cNvPr id="2" name="Slide title"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="685800" y="685800"/><a:ext cx="10744200" cy="1447800"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr><p:txBody><a:bodyPr wrap="square"/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US" sz="3200" b="1"><a:solidFill><a:srgbClr val="2C537D"/></a:solidFill></a:rPr><a:t>${xmlEscape(value)}</a:t></a:r></a:p></p:txBody></p:sp>` : '';

function makePresentation(id) {
  const titles = id === 'seminar' ? ['Seminar presentation', 'Learning objectives', 'Core concepts', 'Discussion', 'References'] :
    id === 'defense' ? ['Project defense', 'Problem statement', 'Methodology', 'Results', 'Conclusions', 'Questions'] : [''];
  const paths = {
    '_rels/.rels': rels([['rId1', 'officeDocument', 'ppt/presentation.xml']]),
    'ppt/presentation.xml': `<p:presentation ${slideNamespace}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>${titles.map((_, index) => `<p:sldId id="${256 + index}" r:id="rId${index + 2}"/>`).join('')}</p:sldIdLst><p:sldSz cx="12192000" cy="6858000" type="screen16x9"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`,
    'ppt/_rels/presentation.xml.rels': rels([['rId1', 'slideMaster', 'slideMasters/slideMaster1.xml'], ...titles.map((_, index) => [`rId${index + 2}`, 'slide', `slides/slide${index + 1}.xml`])]),
    'ppt/slideMasters/slideMaster1.xml': `<p:sldMaster ${slideNamespace}><p:cSld><p:spTree>${rootGroup}</p:spTree></p:cSld><p:clrMap ${colors}/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst><p:txStyles><p:titleStyle/><p:bodyStyle/><p:otherStyle/></p:txStyles></p:sldMaster>`,
    'ppt/slideMasters/_rels/slideMaster1.xml.rels': rels([['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml'], ['rId2', 'theme', '../theme/theme1.xml']]),
    'ppt/slideLayouts/slideLayout1.xml': `<p:sldLayout ${slideNamespace} type="blank" preserve="1"><p:cSld name="Blank"><p:spTree>${rootGroup}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`,
    'ppt/slideLayouts/_rels/slideLayout1.xml.rels': rels([['rId1', 'slideMaster', '../slideMasters/slideMaster1.xml']]),
    'ppt/theme/theme1.xml': theme,
  };
  const overrides = [
    ['ppt/presentation.xml', 'presentationml.presentation.main+xml'],
    ['ppt/slideMasters/slideMaster1.xml', 'presentationml.slideMaster+xml'],
    ['ppt/slideLayouts/slideLayout1.xml', 'presentationml.slideLayout+xml'],
    ['ppt/theme/theme1.xml', 'theme+xml'],
  ];
  titles.forEach((title, index) => {
    const n = index + 1;
    paths[`ppt/slides/slide${n}.xml`] = `<p:sld ${slideNamespace}><p:cSld><p:spTree>${rootGroup}${titleBox(title)}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`;
    paths[`ppt/slides/_rels/slide${n}.xml.rels`] = rels([['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml']]);
    overrides.push([`ppt/slides/slide${n}.xml`, 'presentationml.slide+xml']);
  });
  return { ...paths, '[Content_Types].xml': types(overrides) };
}

function crc32(bytes) {
  let result = 0xffffffff;
  for (const byte of bytes) {
    result ^= byte;
    for (let bit = 0; bit < 8; bit += 1) result = (result >>> 1) ^ (result & 1 ? 0xedb88320 : 0);
  }
  return (result ^ 0xffffffff) >>> 0;
}

function packageOffice(parts) {
  const entries = Object.entries(parts).map(([name, xml]) => {
    const filename = encoder.encode(name);
    const bytes = encoder.encode(xmlHeader + xml);
    return { filename, bytes, checksum: crc32(bytes) };
  });
  const offsetToDirectory = entries.reduce((sum, entry) => sum + 30 + entry.filename.length + entry.bytes.length, 0);
  const directorySize = entries.reduce((sum, entry) => sum + 46 + entry.filename.length, 0);
  const output = new Uint8Array(offsetToDirectory + directorySize + 22);
  const data = new DataView(output.buffer);
  const set16 = (offset, value) => data.setUint16(offset, value, true);
  const set32 = (offset, value) => data.setUint32(offset, value, true);
  let local = 0;
  let directory = offsetToDirectory;
  for (const { filename, bytes, checksum } of entries) {
    set32(local, 0x04034b50);
    set16(local + 4, 20);
    set16(local + 12, 33);
    set32(local + 14, checksum);
    set32(local + 18, bytes.length);
    set32(local + 22, bytes.length);
    set16(local + 26, filename.length);
    output.set(filename, local + 30);
    output.set(bytes, local + 30 + filename.length);
    set32(directory, 0x02014b50);
    set16(directory + 4, 20);
    set16(directory + 6, 20);
    set16(directory + 14, 33);
    set32(directory + 16, checksum);
    set32(directory + 20, bytes.length);
    set32(directory + 24, bytes.length);
    set16(directory + 28, filename.length);
    set32(directory + 42, local);
    output.set(filename, directory + 46);
    local += 30 + filename.length + bytes.length;
    directory += 46 + filename.length;
  }
  set32(directory, 0x06054b50);
  set16(directory + 8, entries.length);
  set16(directory + 10, entries.length);
  set32(directory + 12, directorySize);
  set32(directory + 16, offsetToDirectory);
  return output;
}

function makeWorkbook() {
  const spreadsheet = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const officeRel = relationship.slice(0, -1);
  return {
    '[Content_Types].xml': types([
      ['xl/workbook.xml', 'spreadsheetml.sheet.main+xml'],
      ['xl/worksheets/sheet1.xml', 'spreadsheetml.worksheet+xml'],
    ]),
    '_rels/.rels': rels([['rId1', 'officeDocument', 'xl/workbook.xml']]),
    'xl/workbook.xml': `<workbook xmlns="${spreadsheet}" xmlns:r="${officeRel}"><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': rels([['rId1', 'worksheet', 'worksheets/sheet1.xml']]),
    'xl/worksheets/sheet1.xml': `<worksheet xmlns="${spreadsheet}"><sheetData/></worksheet>`,
  };
}

export function officeTemplate(extension, id) {
  if (!officeTemplates[extension]?.some((candidate) => candidate.id === id)) throw new Error('Choose a supported template.');
  const builders = { docx: makeWord, pptx: makePresentation, xlsx: makeWorkbook };
  return packageOffice(builders[extension](id));
}
