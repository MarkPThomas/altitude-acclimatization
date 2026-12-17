import test from 'node:test'; import assert from 'node:assert';
import {backendEnabled,callBackend,backendUnavailableNotice,probeBackend} from '../backend-sync.js';
test('disabled without config',async()=>{assert.equal(backendEnabled({}),false);await assert.rejects(()=>callBackend('x',{},{ }),/not configured/)});
test('enabled with url+anon',()=>assert.equal(backendEnabled({ALTITUDE_BACKEND:{url:'https://x.supabase.co',anonKey:'anon'}}),true));

test('unavailable notice only when unconfigured',()=>{
  assert.match(backendUnavailableNotice({}),/isn't available yet/);
  assert.equal(backendUnavailableNotice({ALTITUDE_BACKEND:{url:'https://x.supabase.co',anonKey:'a'}}),null);
});
test('probe states',async()=>{
  assert.deepEqual(await probeBackend({}),{state:'unconfigured'});
  const cfg={ALTITUDE_BACKEND:{url:'https://x.supabase.co',anonKey:'a'}};
  assert.equal((await probeBackend(cfg,async()=>{throw new Error('down')})).state,'unreachable');
  const ok=await probeBackend(cfg,async()=>({ok:true,json:async()=>({providers:{strava:true,garmin:false}})}));
  assert.equal(ok.state,'ready'); assert.equal(ok.providers.strava,true);
});
