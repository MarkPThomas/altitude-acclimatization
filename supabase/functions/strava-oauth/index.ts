// @ts-nocheck Strava OAuth start/callback. Env: STRAVA_CLIENT_ID, STRAVA_CLIENT_SECRET, APP_ORIGIN
import {env,requireUser,json,guard} from "../_shared/auth.ts";
Deno.serve((req)=>guard(async()=>{
  const url=new URL(req.url);
  if(url.pathname.endsWith("/start")){
    const {user}=await requireUser(req);
    const state=crypto.randomUUID(); // TODO persist state+user_id server-side, verify on callback
    const p=new URLSearchParams({client_id:env("STRAVA_CLIENT_ID"),redirect_uri:`${url.origin}/functions/v1/strava-oauth/callback`,response_type:"code",scope:"read,activity:read_all,profile:read_all",state});
    return json({authorizeUrl:`https://www.strava.com/oauth/authorize?${p}`});
  }
  if(url.pathname.endsWith("/callback")){
    const code=url.searchParams.get("code"); if(!code) return json({error:"no code"},400);
    const r=await fetch("https://www.strava.com/oauth/token",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({client_id:env("STRAVA_CLIENT_ID"),client_secret:env("STRAVA_CLIENT_SECRET"),code,grant_type:"authorization_code"})});
    if(!r.ok) return json({error:"token exchange failed"},502);
    const t=await r.json();
    // TODO: verify state, encrypt t.refresh_token, upsert connections(provider=strava). Never return tokens to client.
    return Response.redirect(`${env("APP_ORIGIN")}/?strava=connected`);
  }
  return json({error:"not found"},404);
}));
