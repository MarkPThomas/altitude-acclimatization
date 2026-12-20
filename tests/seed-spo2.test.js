import test from 'node:test'; import assert from 'node:assert';
import {readFileSync} from 'node:fs';
import {spo2Series,panelTooltip} from '../chart.js';
const seed=JSON.parse(readFileSync(new URL('../seed-data.json',import.meta.url)));
test('all Dec9-20 readings seeded, Dec11-16 plotted',()=>{
 assert.equal(seed.length,22);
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
 assert.deepEqual(apply.map(e=>e.id),['seed-13','seed-14','seed-15','seed-16','seed-17','seed-18','seed-19','seed-20','seed-21','seed-22']);
 assert.equal(apply.at(-1).spo2,88); // Dec20 TeleferiQo building
 // manual correction of a seed row never overwritten
 const manual={...seed[15],spo2:94,source:'manual'};
 assert.equal(seedSpo2ToApply(seed,[...seed.slice(0,15),manual],[]).length,6); // only new Dec18-20 rows
 // deleted after apply not resurrected; changed seed row upgrades
 assert.equal(seedSpo2ToApply(seed,seed.slice(0,15),seed.map(e=>e.id)).length,0);
 const stale={...seed[14],spo2:90};
 assert.equal(seedSpo2ToApply(seed,[...seed.slice(0,14),stale,seed[15]],[])[0].spo2,93);
});
test('v65 migration: tombstone cannot strand Dec15-17, manual still wins',()=>{
 const existing=seed.slice(0,12);
 const tomb=seed.map(e=>e.id); // appliedIds written, rows never landed
 assert.equal(seedSpo2ToApply(seed,existing,tomb).length,0); // old bug path
 const forced=seedSpo2ToApply(seed,existing,tomb,{forceIds:tomb});
 assert.deepEqual(forced.map(e=>e.id),['seed-13','seed-14','seed-15','seed-16','seed-17','seed-18','seed-19','seed-20','seed-21','seed-22']);
 const manual={...seed[15],spo2:94,source:'manual'};
 assert.equal(seedSpo2ToApply(seed,[...seed.slice(0,15),manual],tomb,{forceIds:tomb}).length,6); // manual Dec17 wins, Dec18-20 forced
});
test('v65 app: panels unhidden before draw, migration resets prefs/range',()=>{
 const app=readFileSync(new URL('../app.js',import.meta.url),'utf8');
 const iUnhide=app.indexOf('fWrap.hidden = !feelingVisible');
 const iDraw=app.indexOf('drawSpo2Chart($(\'#spo2-chart\')');
 assert.ok(iUnhide>0 && iUnhide<iDraw,'feeling unhidden before panel draws');
 assert.match(app,/migration-v65/);
 assert.match(app,/forceIds: seed\.map/);
 assert.match(app,/cache: 'no-store'/);
 assert.match(app,/verifiedIds\.length === seed\.length/);
 const css=readFileSync(new URL('../styles.css',import.meta.url),'utf8');
 assert.match(css,/\[hidden\]\{display:none!important\}/);
 assert.match(css,/#feeling-chart\{height:210px\}/);
});
