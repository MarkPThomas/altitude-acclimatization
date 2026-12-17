import test from 'node:test';import assert from 'node:assert/strict';
import fs from 'node:fs';import {clampDateRange,panDateRange,SPO2_SERIES} from '../chart.js';
test('date range clamp/pan/reset bounds',()=>{
 assert.deepEqual(clampDateRange({start:-5,end:99},10),{start:0,end:9});
 assert.deepEqual(clampDateRange({start:4,end:4},10),{start:4,end:5});
 assert.deepEqual(panDateRange({start:2,end:5},10,10),{start:6,end:9});
 assert.deepEqual(panDateRange({start:2,end:5},-10,10),{start:0,end:3});});
test('SpO2 orbs, HRV diamond legend, legends beneath graphs',()=>{
 assert.ok(SPO2_SERIES.every(s=>s.shape==='circle'));
 const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
 assert.match(html,/sample orb/);assert.match(html,/◆ HRV ms/);
 for(const [canvas,legend] of [['trip-chart','altitude'],['spo2-chart','spo2-hrv'],['strain-chart','strain'],['feeling-chart','feeling']])
  assert.ok(html.indexOf(canvas)<html.indexOf(`data-panel-legend="${legend}"`),legend);
 assert.match(html,/id="range-start"/);assert.match(html,/id="range-window"/);assert.match(html,/Reset full trip/);});
