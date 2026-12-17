import test from 'node:test'; import assert from 'node:assert';
import {backendEnabled,callBackend} from '../backend-sync.js';
test('disabled without config',async()=>{assert.equal(backendEnabled({}),false);await assert.rejects(()=>callBackend('x',{},{ }),/not configured/)});
test('enabled with url+anon',()=>assert.equal(backendEnabled({ALTITUDE_BACKEND:{url:'https://x.supabase.co',anonKey:'anon'}}),true));
