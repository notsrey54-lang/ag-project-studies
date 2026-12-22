import { useEffect, useRef, useState } from 'react';
import { EditorRibbon } from './EmbeddedWorkspace';

const ASSET = '/studio-editor-assets/fabric.mjs';
const W = 960, H = 640;
const limit = 10 * 1024 * 1024;
function validateScene(scene) {
  if (!scene || !Array.isArray(scene.objects) || scene.objects.length > 300) throw new Error('Invalid or oversized design.');
  const visit = value => {
    if (!value || typeof value !== 'object') return;
    for (const [key, val] of Object.entries(value)) {
      if (key === 'src' && (typeof val !== 'string' || !/^data:image\/(png|jpeg|webp);base64,/i.test(val))) throw new Error('Only embedded image files are supported.');
      if (val && typeof val === 'object') visit(val);
    }
  };
  visit(scene);
  if (JSON.stringify(scene).length > limit) throw new Error('Design exceeds 10 MB.');
  return scene;
}
export default function FabricDesignEditor({ initial, onSave }) {
  const node = useRef(null), board = useRef(null), library = useRef(null), picker = useRef(null);
  const [ready, setReady] = useState(false), [message,setMessage] = useState('Opening design…');
  const [fill,setFill] = useState('#2463eb');
  const [text,setText] = useState('Study Studio');
  const [font,setFont] = useState('Arial');
  const [size,setSize] = useState(32);
  const snapshot = useRef(initial);
  useEffect(() => {
    let alive = true, instance;
    import(/* @vite-ignore */ ASSET).then(async lib => {
      if (!alive) return;
      instance = new lib.Canvas(node.current,{ width: W,height:H,backgroundColor:'#ffffff' });
      library.current = lib; board.current = instance;
      if (snapshot.current?.scene) await instance.loadFromJSON(validateScene(snapshot.current.scene));
      if (alive) { instance.requestRenderAll(); setReady(true); setMessage(''); }
    }).catch(error => { if (alive) setMessage('Design could not open: ' + error.message); });
    return () => { alive = false; board.current = null; instance?.dispose(); };
  },[]);
  function add(kind) {
    const c = board.current, f = library.current;
    if (!c || !f) return;
    const props = { left:100,top:80,fill };
    const object = kind === 'text' ? new f.Textbox(text || 'Text',{...props,width:360,fontFamily:font,fontSize:Number(size)}) :
      kind === 'circle' ? new f.Circle({...props,radius:70}) : new f.Rect({...props,width:240,height:150,rx:8,ry:8});
    c.add(object);c.setActiveObject(object);c.requestRenderAll();
  }
  function editSelection(patch) { const c=board.current; const o=c?.getActiveObject(); if(o){o.set(patch);o.setCoords();c.requestRenderAll();} }
  async function image(event) {
    const file=event.currentTarget.files?.[0];event.currentTarget.value='';
    if (!file) return;
    try {
      if(!/^image\/(png|jpeg|webp)$/.test(file.type)||file.size>2*1024*1024) throw new Error('Choose PNG, JPEG or WebP up to 2 MB.');
      const url=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(new Error('Image could not be read.'));r.readAsDataURL(file);});
      const source=await library.current.FabricImage.fromURL(url);
      source.set({left:100,top:80});source.scaleToWidth(Math.min(400,source.width));board.current.add(source);board.current.setActiveObject(source);board.current.requestRenderAll();
    } catch(error){setMessage(error.message);}
  }
  async function save() {
    const c=board.current;if(!c)throw new Error('Design is not open.');
    const scene=validateScene(c.toJSON());
    const png=await c.toBlob({format:'png',multiplier:1});
    if(!png||png.type!=='image/png'||png.size>limit)throw new Error('PNG export exceeds workspace limit.');
    await onSave({format:'studio-fabric-v1',scene,png:new Uint8Array(await png.arrayBuffer()),width:W,height:H});
  }
  function layer(up){const c=board.current;const o=c?.getActiveObject();if(o){if(up)c.bringObjectToFront(o);else c.sendObjectToBack(o);c.requestRenderAll();}}
  function remove(){const c=board.current;const o=c?.getActiveObject();if(o){c.remove(o);c.discardActiveObject();c.requestRenderAll();}}
  return <section aria-label="Design editor">
    <EditorRibbon ready={ready} onSave={save}>
      <div className="embedded-ribbon__group">
        <input aria-label="Design text" value={text} onChange={e=>setText(e.target.value)} />
        <label>Font <select value={font} onChange={e=>{setFont(e.target.value);editSelection({fontFamily:e.target.value});}}><option>Arial</option><option>Georgia</option><option>Verdana</option><option>Times New Roman</option></select></label>
        <label>Size <input type="number" min="8" max="144" value={size} onChange={e=>{const n=Number(e.target.value);if(n>=8&&n<=144){setSize(n);editSelection({fontSize:n});}}}/></label>
        <label>Color <input aria-label="Element color" type="color" value={fill} onChange={e=>{setFill(e.target.value);editSelection({fill:e.target.value});}}/></label>
        <button disabled={!ready} onClick={()=>add('text')}>Add text</button><button disabled={!ready} onClick={()=>add('rect')}>Rectangle</button><button disabled={!ready} onClick={()=>add('circle')}>Circle</button>
        <button disabled={!ready} onClick={()=>picker.current.click()}>Import image</button><input ref={picker} type="file" hidden accept="image/png,image/jpeg,image/webp" onChange={image}/>
        <button disabled={!ready} onClick={()=>layer(true)}>Bring forward</button><button disabled={!ready} onClick={()=>layer(false)}>Send backward</button><button disabled={!ready} onClick={remove}>Delete element</button>
      </div>
      <div className="embedded-ribbon__group"><label>Background <input type="color" defaultValue="#ffffff" onChange={e=>{if(board.current){board.current.backgroundColor=e.target.value;board.current.requestRenderAll();}}}/></label><span>PNG and editable canvas saved privately in your workspace.</span></div>
    </EditorRibbon>
    {message&&<p role="status">{message}</p>}
    <div style={{overflow:'auto',background:'#e9edf4',padding:'1rem'}}><canvas ref={node} width={W} height={H}/></div>
  </section>;
}
