import { createClient } from "jsr:@supabase/supabase-js@2.115.0";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});
const bucket = db.storage.from("studio-course-files");
const source = "2b984e7dfebb72ad1b639b7f31064fa4d18051d2e4b885a7a1880cc09b479fda";
const digest = async (bytes: ArrayBuffer) => Array.from(
  new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)), b => b.toString(16).padStart(2,"0")
).join("");
const headers = {
  "Access-Control-Allow-Origin":"https://ag-study-studioo.netlify.app",
  "Access-Control-Allow-Methods":"GET,OPTIONS",
  "Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox",
  "Cache-Control":"no-store","X-Content-Type-Options":"nosniff",
};

Deno.serve(async req => {
  try {
    if (req.method === "OPTIONS") return new Response(null,{status:204,headers});
    if (req.method !== "GET") return new Response(null,{status:405,headers});
    const {data,error} = await db.from("cms_subjects").select("id")
      .eq("id","BUC111").eq("status","published").eq("archived",false).maybeSingle();
    if (error) throw error;
    if (!data) return new Response(null,{status:404,headers});
    const file = await bucket.download("BUC111/" + source + ".html");
    if (!file.data) throw new Error("File unavailable");
    const bytes = await file.data.arrayBuffer();
    if (await digest(bytes) !== source) throw new Error("File verification failed");
    return new Response(bytes,{headers:{...headers,"Content-Type":"text/html; charset=utf-8"}});
  } catch { return new Response(null,{status:503,headers}); }
});
