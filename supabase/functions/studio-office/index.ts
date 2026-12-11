import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2.115.0";

const bucket = "studio-office-files";
const maxBytes = 10 * 1024 * 1024;
const sessionSeconds = 4 * 60 * 60;
const publicOrigin = "https://ag-study-studioo.netlify.app";
const namePattern = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.(docx|pptx)$/i;
const mime = {
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
} as const;
const encode = new TextEncoder();
const as64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const un64 = (value: string) => Uint8Array.from(atob(value.replace(/-/g, "+").replace(/_/g, "/")), (char) => char.charCodeAt(0));
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

function configuration() {
  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const secret = Deno.env.get("ONLYOFFICE_JWT_SECRET");
  const ticket = Deno.env.get("STUDIO_OFFICE_TICKET_SECRET");
  const origin = Deno.env.get("ONLYOFFICE_DOCS_URL");
  if (!url || !serviceKey || !origin || !secret || secret.length < 32 || !ticket || ticket.length < 32 || secret === ticket) return null;
  const docs = new URL(origin);
  if (docs.protocol !== "https:" || docs.username || docs.password || docs.pathname !== "/" || docs.search || docs.hash) return null;
  return { docs, url, serviceKey, secret, ticket };
}
type Config = NonNullable<ReturnType<typeof configuration>>;

const signKey = (secret: string) => crypto.subtle.importKey("raw", encode.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);

async function signed(payload: Record<string, unknown>, secret: string) {
  const data = `${as64(encode.encode('{"alg":"HS256","typ":"JWT"}'))}.${as64(encode.encode(JSON.stringify(payload)))}`;
  const mac = await crypto.subtle.sign("HMAC", await signKey(secret), encode.encode(data));
  return `${data}.${as64(new Uint8Array(mac))}`;
}

async function verified(token: string, secret: string) {
  if (!token || token.length > 15_000) return null;
  try {
    const [head, body, mac, extra] = token.split(".");
    const decoder = new TextDecoder();
    if (!head || !body || !mac || extra !== undefined || JSON.parse(decoder.decode(un64(head))).alg !== "HS256") return null;
    if (!(await crypto.subtle.verify("HMAC", await signKey(secret), un64(mac), encode.encode(`${head}.${body}`)))) return null;
    const payload = JSON.parse(decoder.decode(un64(body)));
    const now = Math.floor(Date.now() / 1000);
    if (typeof payload.exp === "number" && payload.exp <= now) return null;
    if (typeof payload.nbf === "number" && payload.nbf > now + 30) return null;
    return payload;
  } catch {
    return null;
  }
}

async function officeBytes(request: Request | Response, extension: keyof typeof mime) {
  const size = Number(request.headers.get("Content-Length") || 0);
  if (size > maxBytes) throw new Error("The Office file exceeds 10 MB.");
  if (!request.body) throw new Error("The Office file is empty.");
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  while (true) {
    const read = await reader.read();
    if (read.done) break;
    length += read.value.length;
    if (length > maxBytes) { await reader.cancel(); throw new Error("The Office file exceeds 10 MB."); }
    chunks.push(read.value);
  }
  const bytes = new Uint8Array(length);
  let position = 0;
  for (const chunk of chunks) { bytes.set(chunk, position); position += chunk.length; }
  checkPackage(bytes, extension);
  return bytes;
}

function checkPackage(bytes: Uint8Array, extension: keyof typeof mime) {
  const badFile = () => new Error(`Choose a valid macro-free .${extension} file.`);
  if (bytes.length < 22) throw badFile();
  const data = new DataView(bytes.buffer);
  const get16 = (address: number) => data.getUint16(address, true);
  const get32 = (address: number) => data.getUint32(address, true);
  if (get32(0) !== 0x04034b50) throw badFile();
  let end = bytes.length - 22;
  const min = Math.max(0, end - 65535);
  while (end > min && get32(end) !== 0x06054b50) end -= 1;
  if (get32(end) !== 0x06054b50 || end + 22 + get16(end + 20) !== bytes.length ||
      get16(end + 4) !== 0 || get16(end + 6) !== 0 || get16(end + 8) !== get16(end + 10)) throw badFile();
  const count = get16(end + 10);
  const expected = extension === "docx" ? "word/document.xml" : "ppt/presentation.xml";
  const decoder = new TextDecoder();
  let offset = get32(end + 16);
  if (!count || count > 2500 || offset + get32(end + 12) !== end) throw badFile();
  const names = new Set();
  let expanded = 0;
  for (let i = 0; i < count; i += 1) {
    if (offset + 46 > end || get32(offset) !== 0x02014b50) throw badFile();
    const flags = get16(offset + 8);
    const method = get16(offset + 10);
    const nameLength = get16(offset + 28);
    const next = offset + 46 + nameLength + get16(offset + 30) + get16(offset + 32);
    if ((flags & 1) || ![0, 8].includes(method) || !nameLength || next > end) throw badFile();
    const path = decoder.decode(bytes.subarray(offset + 46, offset + 46 + nameLength));
    if (names.has(path) || /(?:vbaproject|vbadata|activex|embeddings\/|(^|\/)\.\.\/|\\)/i.test(path) || path.startsWith("/")) throw badFile();
    const local = get32(offset + 42);
    const compressed = get32(offset + 20);
    if (local + 30 > bytes.length || get32(local) !== 0x04034b50 ||
      local + 30 + get16(local + 26) + get16(local + 28) + compressed > get32(end + 16)) throw badFile();
    const localName = decoder.decode(bytes.subarray(local + 30, local + 30 + get16(local + 26)));
    if (path !== localName) throw badFile();
    expanded += get32(offset + 24);
    if (expanded > 70 * 1024 * 1024) throw new Error("The expanded Office document is too large.");
    names.add(path);
    offset = next;
  }
  if (!names.has("[Content_Types].xml") || !names.has(expected) || offset !== end) throw badFile();
}

function link(config: Config, action: string, ticket: string) {
  const endpoint = new URL("/functions/v1/studio-office", config.url);
  endpoint.searchParams.set("action", action);
  endpoint.searchParams.set("ticket", ticket);
  return endpoint.href;
}

function withCors(response: Response) {
  response.headers.set("Access-Control-Allow-Origin", publicOrigin);
  response.headers.set("Access-Control-Allow-Headers", "apikey, authorization, content-type, x-office-name");
  response.headers.set("Access-Control-Allow-Methods", "GET, HEAD, POST, OPTIONS");
  response.headers.set("Vary", "Origin");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}

async function handler(request: Request) {
  const url = new URL(request.url);
  const action = url.searchParams.get("action") || "status";
  if (request.method === "OPTIONS") return new Response(null, { status: 204 });
  const config = configuration();
  if (action === "status" && request.method === "GET") return json({ available: Boolean(config) });
  if (!config) return json({ error: "ONLYOFFICE Docs is not connected." }, 503);
  const db = createClient(config.url, config.serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const files = db.storage.from(bucket);

  if (action === "open" && request.method === "POST" && request.headers.get("origin") === publicOrigin) {
    const extension = url.searchParams.get("format");
    if (extension !== "docx" && extension !== "pptx") return json({ error: "Choose a DOCX or PPTX file." }, 400);
    let bytes: Uint8Array;
    try { bytes = await officeBytes(request, extension); } catch (error) { return json({ error: String((error as Error).message) }, 400); }
    const stem = (request.headers.get("x-office-name") || `Untitled.${extension}`).replace(/[^\w .-]/g, "_").slice(0, 90).replace(/\.(docx|pptx)$/i, "");
    const title = `${stem || "Untitled"}.${extension}`;
    const key = crypto.randomUUID();
    const path = `${key}.${extension}`;
    const exp = Math.floor(Date.now() / 1000) + sessionSeconds;
    const sourceToken = await signed({ path, exp, aud: "source" }, config.ticket);
    const browserToken = await signed({ path, exp, aud: "browser" }, config.ticket);
    const callbackToken = await signed({ path, exp: exp + 3600, aud: "callback" }, config.ticket);
    const upload = await files.upload(path, bytes, { contentType: mime[extension], upsert: false });
    if (upload.error) return json({ error: "The temporary Office file could not be stored." }, 503);
    const editor = {
      type: "desktop",
      documentType: extension === "docx" ? "word" : "slide",
      document: {
        title, fileType: extension, key, url: link(config, "source", sourceToken),
        permissions: { edit: true, download: true, print: true, copy: true },
      },
      editorConfig: {
        mode: "edit", lang: "en", callbackUrl: link(config, "callback", callbackToken),
        user: { id: key, name: "Study Studio" },
        customization: { forcesave: true, autosave: true },
      },
      width: "100%",
      height: "100%",
    };
    return json({ editor: { ...editor, token: await signed(editor, config.secret) }, docsOrigin: config.docs.origin, browserToken });
  }

  const token = url.searchParams.get("ticket") || "";
  const session = await verified(token, config.ticket);
  const file = typeof session?.path === "string" ? session.path.match(namePattern) : null;
  if (!file) return json({ error: "This Office session is invalid or expired." }, 401);
  const [, key, format] = file;
  const extension = format as keyof typeof mime;
  const path = file[0];

  if (action === "source" && session.aud === "source" && ["GET", "HEAD"].includes(request.method)) {
    const result = await files.download(path);
    if (result.error) return json({ error: "The source file is unavailable." }, 404);
    return new Response(request.method === "HEAD" ? null : result.data, {
      headers: { "Content-Type": mime[extension], "Content-Length": String(result.data.size), "Cache-Control": "private, no-store" },
    });
  }

  if (action === "delete" && session.aud === "browser" && request.method === "POST" && request.headers.get("origin") === publicOrigin) {
    const removed = await files.remove([path]);
    return removed.error ? json({ error: "The temporary Office file could not be removed." }, 503) : json({ ok: true });
  }

  if (action === "callback" && session.aud === "callback" && request.method === "POST") {
    const header = request.headers.get("authorization")?.match(/^Bearer ([^\s]+)$/i)?.[1];
    const event = await request.json().catch(() => null);
    const proof = await verified(header || event?.token || "", config.secret);
    const payload = proof?.payload ?? proof;
    if (!event || !payload || payload.key !== event.key || payload.key !== key || payload.status !== event.status) return json({ error: 1 }, 403);
    if (![2, 6].includes(payload.status)) return json({ error: 0 });
    if (typeof payload.url !== "string" || payload.url !== event.url) return json({ error: 1 }, 403);
    const download = new URL(payload.url);
    if (download.origin !== config.docs.origin || download.username || download.password) return json({ error: 1 }, 403);
    const response = await fetch(download, { redirect: "error", signal: AbortSignal.timeout(15000) });
    if (!response.ok) return json({ error: 1 }, 502);
    const bytes = await officeBytes(response, extension);
    const current = await files.download(path);
    if (current.error) return json({ error: 1 }, 409);
    const saved = await files.update(path, bytes, { contentType: mime[extension] });
    return json({ error: saved.error ? 1 : 0 });
  }

  return json({ error: "Office action is unavailable." }, 404);
}

Deno.serve(async (request) => {
  try {
    const response = await handler(request);
    return withCors(response);
  } catch (error) {
    console.error("Studio Office request failed", error instanceof Error ? error.name : "Error");
    return withCors(json({ error: "The Office service could not complete the request." }, 502));
  }
});
