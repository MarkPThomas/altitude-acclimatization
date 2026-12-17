import test from 'node:test'; import assert from 'node:assert';
import {readFileSync} from 'node:fs';
import {spo2Series,panelTooltip} from '../chart.js';
const seed=JSON.parse(readFileSync(new URL('../seed-data.json',import.meta.url)));
test('all Dec9-16 readings seeded, Dec11-16 plotted',()=>{
 assert.equal(seed.length,15);
 const dates=Array.from({length:6},(_,i)=>`2026-12-${11+i}`);
 const pts=spo2Series(seed,dates).points;
 assert.equal(pts.length,12); // Dec12x2 13x3 14x4 15x2 16x1, none Dec11
 assert.ok(pts.some(p=>p.date==='2026-12-16'&&p.spo2===93&&p.pi===3.6));
 const tt=panelTooltip('spo2-hrv',{date:'2026-12-15'},{entries:seed,checkins:[],dates});
 assert.match(tt.lines[0],/● SpO2 90%/); assert.match(tt.lines[1],/● SpO2 92%.*reliable/);
});
