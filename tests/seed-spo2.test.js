import test from 'node:test'; import assert from 'node:assert';
import {readFileSync} from 'node:fs';
import {spo2Series,panelTooltip} from '../chart.js';
const seed=JSON.parse(readFileSync(new URL('../seed-data.json',import.meta.url)));
test('all Dec9-16 readings seeded, Dec11-16 plotted',()=>{
 assert.equal(seed.length,16);
 const dates=Array.from({length:6},(_,i)=>`2026-12-${11+i}`);
 const pts=spo2Series(seed,dates).points;
 assert.equal(pts.length,12); // Dec12x2 13x3 14x4 15x2 16x1, none Dec11
 assert.ok(pts.some(p=>p.date==='2026-12-16'&&p.spo2===93&&p.pi===3.6));
 const tt=panelTooltip('spo2-hrv',{date:'2026-12-15'},{entries:seed,checkins:[],dates});
 assert.match(tt.lines[0],/● SpO2 90%/); assert.match(tt.lines[1],/● SpO2 92%.*reliable/);
});
import {seedSpo2ToApply} from '../seed-spo2.js';
test('seed merge into existing DB: recent rows apply, manual/deleted preserved',()=>{
 const existing=seed.slice(0,12); // old DB stops Dec 14
 const apply=seedSpo2ToApply(seed,existing,existing.map(e=>e.id));
 assert.deepEqual(apply.map(e=>e.id),['seed-13','seed-14','seed-15','seed-16']);
 assert.equal(apply.at(-1).spo2,96); // Dec17 DEN
 // manual correction of a seed row never overwritten
 const manual={...seed[15],spo2:94,source:'manual'};
 assert.equal(seedSpo2ToApply(seed,[...seed.slice(0,15),manual],[]).length,0);
 // deleted after apply not resurrected; changed seed row upgrades
 assert.equal(seedSpo2ToApply(seed,seed.slice(0,15),seed.map(e=>e.id)).length,0);
 const stale={...seed[14],spo2:90};
 assert.equal(seedSpo2ToApply(seed,[...seed.slice(0,14),stale,seed[15]],[])[0].spo2,93);
});
