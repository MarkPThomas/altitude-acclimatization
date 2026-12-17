// @ts-nocheck Deno Edge Function shared helpers. Secrets from env only.
export const env=(k:string)=>{const v=Deno.env.get(k); if(!v) throw new Error(`missing env ${k}`); return v};
export async function requireUser(req:Request){
  const {createClient}=await import("jsr:@supabase/supabase-js@2");
  const sb=createClient(env("SUPABASE_URL"),env("SUPABASE_ANON_KEY"),{global:{headers:{Authorization:req.headers.get("Authorization")??""}}});
  const {data,error}=await sb.auth.getUser(); if(error||!data.user) throw new Response("unauthorized",{status:401});
  const admin=createClient(env("SUPABASE_URL"),env("SUPABASE_SERVICE_ROLE_KEY"));
  return {user:data.user,sb,admin};
}
export const json=(b:unknown,s=200)=>new Response(JSON.stringify(b),{status:s,headers:{"content-type":"application/json"}});

// Run a handler that may throw a Response (e.g. requireUser 401) and
// return it instead of an uncaught 500.
export async function guard(fn: () => Promise<Response>): Promise<Response> {
  try { return await fn(); }
  catch (e) { if (e instanceof Response) return e; throw e; }
}
