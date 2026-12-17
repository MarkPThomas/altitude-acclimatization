// @ts-nocheck Pull Strava activities -> activities table (max altitude etc.)
import {env,requireUser,json,guard} from "../_shared/auth.ts";
Deno.serve((req)=>guard(async()=>{
  const {user,admin}=await requireUser(req);
  // TODO decrypt refresh token from connections, refresh (persist rotated token), then:
  // GET https://www.strava.com/api/v3/athlete/activities?after=&per_page=100  Bearer access
  // map elev_high->max_altitude_m, dedupe PK(user,provider,id), update last_sync_at
  return json({ok:false,note:"scaffold: token store encryption TODO",user:user.id},501);
}));
