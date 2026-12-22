// Login-free development workspace. Never calls a privileged endpoint and
// never reads the original administrator drafts or user storage.
const key='ag-studio-development-catalog-v1';
function read() {
  const raw=localStorage.getItem(key);
  if(!raw)return { drafts:{}, versions:[], published:null };
  const value=JSON.parse(raw);
  if(!value||typeof value.drafts!=='object'||!Array.isArray(value.versions))throw new Error('Development data could not be read.');
  return value;
}
function write(value) {
  const raw=JSON.stringify(value);
  if(raw.length>3_500_000)throw new Error('Development workspace exceeds browser capacity. Reduce large images or drafts.');
  localStorage.setItem(key,raw);
}
function documentOf(value) {
  if(!value||!Array.isArray(value.subjects))throw new Error('Invalid development catalog.');
  return structuredClone(value);
}
export function readDevelopmentPublished() {
  try{return read().published?.subjects||null;}catch{return null;}
}
export function resetDevelopmentPublished() {
  const value=read();value.published=null;write(value);
}
export async function developmentRequest(action,args={}) {
  const data=read(),name=args.draftKey||'manual';
  if(action==='load_draft')return {draft:data.drafts[name]||null};
  if(action==='save_draft'){
    const prior=data.drafts[name]?.version||0;
    if(args.baseVersion!==prior)throw new Error('Draft changed in another tab. Reload before saving.');
    const document=documentOf(args.document),version=prior+1;
    const draft={version,document};
    data.drafts[name]=draft;
    if(args.checkpoint){data.versions.push({id:crypto.randomUUID(),version,label:'Development draft',created_at:new Date().toISOString(),document});data.versions=data.versions.slice(-5);}
    write(data);return {draft};
  }
  if(action==='publish'){
    data.published=documentOf(args.content);write(data);return {ok:true};
  }
  if(action==='list_versions')return {versions:data.versions.map(({document,...metadata})=>metadata).reverse()};
  if(action==='restore_version'){
    const source=data.versions.find(v=>v.version===args.version);
    if(!source)throw new Error('Development checkpoint no longer exists.');
    const prior=data.drafts.manual?.version||0;
    if(prior!==args.baseVersion)throw new Error('Draft changed in another tab.');
    const draft={version:prior+1,document:documentOf(source.document)};data.drafts.manual=draft;write(data);return {draft};
  }
  if(action==='upload_asset'){
    if(!['image/png','image/webp','image/jpeg'].includes(args.contentType)||typeof args.data!=='string'||!args.data.match(/^[A-Za-z0-9+/=]+$/)||args.data.length>1_500_000)throw new Error('Choose a smaller PNG, JPEG or WebP for a development draft.');
    return {asset:{url:'data:'+args.contentType+';base64,'+args.data}};
  }
  // Deliberately deny shared catalog, privileged uploads, auth, and all other actions.
  throw new Error('This operation is not supported in login-free development mode.');
}
