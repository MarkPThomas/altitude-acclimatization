// @ts-nocheck Garmin Personal API: key (encrypted, env/user connection) -> 24h token -> health pull
import {env,requireUser,json,guard} from "../_shared/auth.ts";
Deno.serve((req)=>guard(async()=>{
  const {user}=await requireUser(req);
  // TODO decrypt user's Garmin key from connections; POST https://personal.connectapi.garmin.com/personalapitoken-service/personal-api/personal-api-key/token Authorization: ApiKey <key>
  // then pull HRV/resting HR/Body Battery/stress/sleep/SpO2 endpoints, map daily_health source=garmin-api, manual wins in client merge.
  return json({ok:false,note:"scaffold: key store + endpoint mapping TODO",user:user.id},501);
}));
