import { createClient } from "jsr:@supabase/supabase-js@2.115.0";

const origin = "https://ag-study-studioo.netlify.app";
// Restrict cross-origin access to the existing Study Studio deployments.
const sites = new Set([origin, "https://ag-study-studio.netlify.app"]);
const headers = {
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Headers": "apikey,authorization,content-type,x-study-device",
  "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
  "Access-Control-Expose-Headers": "x-study-revision,x-study-checksum",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
};
const project = Deno.env.get("SUPABASE_URL")!;
const db = createClient(project, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});
const files = db.storage.from("studio-learner-files");
const archives = db.storage.from("ag-studio-migration-archive");
const table = "studio_learner_items";
const slots = new Set(["profile","gpa","theme","editor-word","editor-powerpoint","editor-excel","editor-canva"]);
const encoder = new TextEncoder();
const digest = async (value: Uint8Array) => Array.from(new Uint8Array(
  await crypto.subtle.digest("SHA-256",value)
), b => b.toString(16).padStart(2,"0")).join("");
const json = (status: number, data: unknown) => Response.json(data,{ status,headers });
const failure = (status: number, error: string) => json(status,{error});
const checked = <T>(result: {data:T;error:unknown}) => {
  if (result.error) throw new Error("Backend operation failed");
  return result.data;
};

async function identity(req: Request) {
  const device = req.headers.get("x-study-device");
  if (device !== null) {
    // This grants access exclusively to the sender's encrypted guest namespace.
    // The device encryption key is independent and never sent to the server.
    if (!/^[0-9a-f]{64}$/.test(device)) return null;
    return {key:"device-" + await digest(encoder.encode(device)), id:null};
  }
  const token = req.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token || token.length > 8192) return null;
  const {data,error} = await db.auth.getUser(token);
  if (error || !data.user?.email_confirmed_at || data.user.is_anonymous) return null;
  return {key:"user-" + data.user.id, id:data.user.id};
}

async function readLimited(req: Request, limit: number) {
  if (!req.body || Number(req.headers.get("content-length")) > limit) return null;
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let n = 0;
  while (true) {
    const {value,done} = await reader.read();
    if (done) break;
    n += value.length;
    if (n > limit) { await reader.cancel(); return null; }
    chunks.push(value);
  }
  const bytes = new Uint8Array(n);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk,offset); offset += chunk.length; }
  return bytes;
}

function valid(kind: string, raw: string, guest: boolean) {
  if (guest) return /^v1\.[A-Za-z0-9+/]+=*$/.test(raw) && raw.length >= 43;
  try {
    const v = JSON.parse(raw);
    if (kind === "theme") return v === "light" || v === "dark";
    if (kind === "gpa") return v?.version === 1 && Array.isArray(v.terms);
    if (kind === "profile") return v?.version === 1 && typeof v === "object" && !Array.isArray(v);
    return v?.format === "ag-legacy-v1" && v.source === kind && Array.isArray(v.value);
  } catch { return false; }
}

async function putVerified(bucket: typeof files, path: string, bytes: Uint8Array, sum: string, archive = false) {
  const put = await bucket.upload(path,bytes,{
    contentType: archive ? "application/json" : "application/octet-stream", upsert:false, cacheControl:"0",
  });
  // Imports use a content-addressed path. A retry must verify the existing bytes.
  if (put.error && !archive) throw new Error("Upload failed");
  const blob = checked(await bucket.download(path));
  if (!blob || blob.size !== bytes.length ||
      await digest(new Uint8Array(await blob.arrayBuffer())) !== sum) throw new Error("Readback failed");
}

async function handle(req: Request) {
  if (req.method === "OPTIONS") return new Response(null,{status:204,headers});
  const site = req.headers.get("origin");
  if (site && !sites.has(site)) return failure(403,"Unexpected origin.");
  if (!["GET","POST"].includes(req.method)) return failure(405,"Unsupported method.");
  const owner = await identity(req);
  if (!owner) return failure(401,"Sign in to your study account.");
  const query = new URL(req.url).searchParams;
  const kind = query.get("slot") || "";
  if (kind === "index" && req.method === "GET") {
    const rows = checked(await db.from(table).select("kind,revision,checksum,updated_at").eq("owner_key",owner.key));
    return json(200,{items:rows});
  }
  if (!slots.has(kind)) return failure(400,"Unknown study item.");
  const editor = kind.startsWith("editor-");
  const row = checked(await db.from(table).select("*").eq("owner_key",owner.key).eq("kind",kind).maybeSingle());
  if (req.method === "GET") {
    if (!row) return new Response(null,{status:204,headers});
    const bytes = editor
      ? new Uint8Array(await checked(await files.download(row.object_path))!.arrayBuffer())
      : encoder.encode(row.payload);
    if (bytes.length !== row.byte_count || await digest(bytes) !== row.checksum) return failure(502,"The saved copy could not be verified.");
    return new Response(bytes,{headers:{...headers,"Content-Type":"application/octet-stream",
      "x-study-revision":String(row.revision),"x-study-checksum":row.checksum}});
  }
  const expected = Number(query.get("revision"));
  if (!query.has("revision") || !Number.isSafeInteger(expected) || expected < 0) return failure(400,"Invalid version.");
  const importing = query.get("import") === "1";
  const conflict = () => failure(409,"A newer copy exists. Keep this page open and save a separate copy before reloading.");
  if ((row?.revision ?? 0) !== expected || (importing && row)) return conflict();
  const bytes = await readLimited(req,editor ? 25165824 : 2097152);
  if (!bytes?.length) return failure(413,"This item exceeds the save limit.");
  const payload = new TextDecoder("utf-8",{fatal:true}).decode(bytes);
  if (!valid(kind,payload,!owner.id)) return failure(400,"Unsupported study format.");
  const checksum = await digest(bytes);
  const reserve = async (scope:string) => checked(await db.rpc("studio_reserve_write",{p_scope:scope,p_bytes:bytes.length}));
  if ((!owner.id && !await reserve("guest-total")) || !await reserve(owner.key)) return failure(429,"Save limit reached. Keep this page open and retry later.");
  const prefix = owner.key + "/" + kind + "/";
  const path = editor ? prefix + crypto.randomUUID() + ".bin" : null;
  let original = row?.import_path ?? null;
  if (importing && owner.id) {
    if (bytes.length > 10485760) return failure(413,"This import exceeds the 10 MB archive limit.");
    original = owner.id + "/" + kind + "/" + checksum + ".json";
    await putVerified(archives,original,bytes,checksum,true);
    const receipt = await db.from("ag_studio_migration_receipts").insert({
      user_id:owner.id,source_kind:kind,checksum,object_path:original,byte_count:bytes.length,
    });
    if (receipt.error && receipt.error.code !== "23505") throw new Error("Receipt failed");
  } else if (importing) {
    original = prefix + "source-" + crypto.randomUUID() + ".bin";
    await putVerified(files,original,bytes,checksum);
  }
  if (path) await putVerified(files,path,bytes,checksum);
  const next = { owner_key:owner.key,user_id:owner.id,kind,revision:expected+1,
    payload:editor ? null : payload,object_path:path,previous_path:row?.object_path ?? null,
    import_path:original,checksum,byte_count:bytes.length,updated_at:new Date().toISOString() };
  const saved = row
    ? await db.from(table).update(next).eq("owner_key",owner.key).eq("kind",kind).eq("revision",expected).select("revision,checksum").maybeSingle()
    : await db.from(table).insert(next).select("revision,checksum").maybeSingle();
  if (saved.error?.code === "23505" || (!saved.error && !saved.data)) {
    if (path) await files.remove([path]);
    if (importing && !owner.id && original) await files.remove([original]);
    return conflict();
  }
  checked(saved);
  // The previous and original imports stay recoverable. Only prune an older working copy.
  if (row?.previous_path?.startsWith(prefix) && row.previous_path !== original) {
    await files.remove([row.previous_path]).catch(() => undefined);
  }
  return json(200,saved.data);
}

Deno.serve(async req => {
  let response: Response;
  try { response = await handle(req); }
  catch { response = failure(503,"Could not verify the cloud copy. Keep this page open and retry."); }
  const site = req.headers.get("origin");
  if (site && sites.has(site)) response.headers.set("Access-Control-Allow-Origin", site);
  response.headers.set("Vary","Origin");
  return response;
});
