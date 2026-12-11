import { useRef, useState } from 'react';
import { EditorContent, useEditor, useEditorState } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { TableKit } from '@tiptap/extension-table';
import Image from '@tiptap/extension-image';
import TextAlign from '@tiptap/extension-text-align';
import { TextStyleKit } from '@tiptap/extension-text-style';
import { EditorRibbon } from './EmbeddedWorkspace';

const extensions = [
  StarterKit.configure({ link: { openOnClick: false } }),
  TextStyleKit, TableKit, Image.configure({ allowBase64: true }),
  TextAlign.configure({ types: ['heading', 'paragraph'] }),
];
const fonts = ['Inter', 'Arial', 'Georgia', 'Times New Roman', 'Courier New'];
const sizes = [10, 11, 12, 14, 16, 18, 24, 32, 48];

export default function WordEditor({ initial, onSave }) {
  const imageInput = useRef(null);
  const content = useRef(initial || '<p></p>');
  const [notice, setNotice] = useState('');
  const editor = useEditor({
    extensions, content: content.current,
    onUpdate: ({ editor: current }) => { content.current = current.getHTML(); },
    editorProps: { attributes: { class: 'embedded-page', 'aria-label': 'Document body', role: 'textbox', 'aria-multiline': 'true' } },
  });
  const selected = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      bold: current.isActive('bold'), italic: current.isActive('italic'), underline: current.isActive('underline'),
      table: current.isActive('table'),
      style: [1, 2, 3].find((level) => current.isActive('heading', { level })) || 0,
      font: current.getAttributes('textStyle').fontFamily || '', size: current.getAttributes('textStyle').fontSize || '',
    }),
  });
  if (!editor) return null;
  const edit = () => editor.chain().focus();
  function insertPicture(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type) || file.size > 5 * 1024 * 1024) {
      setNotice('Choose a PNG, JPEG, WebP or GIF under 5 MB.');
      return;
    }
    setNotice('');
    const read = new FileReader();
    read.onload = () => edit().setImage({ src: String(read.result), alt: file.name }).run();
    read.onerror = () => setNotice('Unable to read the selected image.');
    read.readAsDataURL(file);
  }
  return <section aria-label="Document editor">
    <EditorRibbon onSave={() => onSave(content.current)}>
      <div className="embedded-ribbon__group">
        <button type="button" onClick={() => edit().undo().run()}>Undo</button>
        <button type="button" onClick={() => edit().redo().run()}>Redo</button>
      </div>
      <div className="embedded-ribbon__group">
        <select aria-label="Text style" value={selected?.style ?? 0} onChange={(event) => {
          const level = Number(event.target.value);
          if (level) edit().setHeading({ level }).run();
          else edit().setParagraph().run();
        }}>
          <option value="0">Normal text</option>
          {[1, 2, 3].map((level) => <option key={level} value={level}>Heading {level}</option>)}
        </select>
        <select aria-label="Font family" value={selected?.font || ''} onChange={(event) => {
          if (event.target.value) edit().setFontFamily(event.target.value).run();
          else edit().unsetFontFamily().run();
        }}>
          <option value="">Default font</option>
          {fonts.map((font) => <option key={font}>{font}</option>)}
        </select>
        <select aria-label="Font size" value={selected?.size || ''} onChange={(event) => {
          if (event.target.value) edit().setFontSize(event.target.value).run();
          else edit().unsetFontSize().run();
        }}>
          <option value="">Default size</option>
          {sizes.map((size) => <option key={size} value={size + 'pt'}>{size} pt</option>)}
        </select>
        <button type="button" aria-pressed={selected?.bold} onClick={() => edit().toggleBold().run()}><strong>Bold</strong></button>
        <button type="button" aria-pressed={selected?.italic} onClick={() => edit().toggleItalic().run()}><em>Italic</em></button>
        <button type="button" aria-pressed={selected?.underline} onClick={() => edit().toggleUnderline().run()}>Underline</button>
        <input type="color" aria-label="Text color" onChange={(event) => edit().setColor(event.target.value).run()} />
      </div>
      <div className="embedded-ribbon__group">
        <button type="button" onClick={() => edit().setTextAlign('left').run()}>Align left</button>
        <button type="button" onClick={() => edit().setTextAlign('center').run()}>Center</button>
        <button type="button" onClick={() => edit().setTextAlign('right').run()}>Align right</button>
        <button type="button" onClick={() => edit().toggleBulletList().run()}>Bullets</button>
        <button type="button" onClick={() => edit().toggleOrderedList().run()}>Numbering</button>
      </div>
      <div className="embedded-ribbon__group">
        <button type="button" onClick={() => imageInput.current.click()}>Insert image</button>
        <input ref={imageInput} type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden onChange={insertPicture} />
        <button type="button" onClick={() => edit().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}>Insert table</button>
        {selected?.table ? <>
          <button type="button" onClick={() => edit().addRowAfter().run()}>Add row</button>
          <button type="button" onClick={() => edit().addColumnAfter().run()}>Add column</button>
          <button type="button" onClick={() => edit().deleteTable().run()}>Remove table</button>
        </> : null}
      </div>
    </EditorRibbon>
    {notice ? <p role="alert">{notice}</p> : null}
    <div className="embedded-paper-tray"><EditorContent editor={editor} /></div>
  </section>;
}
