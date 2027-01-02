import test from 'node:test';import assert from 'node:assert/strict';
import fs from 'node:fs';import {clampDateRange,panDateRange,SPO2_SERIES} from '../chart.js';
test('date range clamp/pan/reset bounds',()=>{
 assert.deepEqual(clampDateRange({start:-5,end:99},10),{start:0,end:9});
 assert.deepEqual(clampDateRange({start:4,end:4},10),{start:4,end:5});
 assert.deepEqual(panDateRange({start:2,end:5},10,10),{start:6,end:9});
 assert.deepEqual(panDateRange({start:2,end:5},-10,10),{start:0,end:3});});
test('SpO2 orbs, HRV diamond legend, title accordions above graphs',()=>{
 assert.ok(SPO2_SERIES.every(s=>s.shape==='circle'));
 const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
 assert.doesNotMatch(html,/sample orb/);assert.doesNotMatch(html,/solid orbs, color = time of day/);for(const t of ['morning','midday','evening']) assert.match(html,new RegExp(`<strong>SpO2 % ${t}</strong>`));assert.match(html,/HRV ms/);assert.match(html,/hollow-diamond/);
 for(const [canvas,legend] of [['trip-chart','altitude'],['spo2-chart','spo2-hrv'],['strain-chart','strain'],['feeling-chart','feeling']])
  assert.ok(html.indexOf(`data-panel-legend="${legend}"`)<html.indexOf(canvas),legend);
 assert.match(html,/id="range-start"/);assert.match(html,/id="range-window"/);assert.match(html,/Reset full trip/);});
test('date range is compact sticky top row above panels',()=>{
 const css=fs.readFileSync(new URL('../styles.css',import.meta.url),'utf8');
 const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
 assert.match(css,/#date-range\{position:sticky;top:0;z-index:20;background:var\(--card\)/);
 assert.match(css,/grid-template-columns:minmax\(0,1fr\) auto/);
 // sticky element must precede all four panels inside the same card
 for(const c of ['trip-chart','spo2-chart','strain-chart','feeling-chart'])
  assert.ok(html.indexOf('id="date-range"')<html.indexOf(c),c);
 // no ancestor overflow that would break sticky
 assert.doesNotMatch(css,/(?:#stacked-panels|\.card|main|body)\{[^}]*overflow/);});
test('no redundant Planned nodes legend row; hollow samples stay in Sleep/Highpoint',()=>{
 const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
 assert.doesNotMatch(html,/Planned nodes/);
 assert.doesNotMatch(html,/data-layer="planned"/);
 assert.match(html,/hollow-circle/);assert.match(html,/hollow-triangle/);
 assert.match(html,/recorded \/ assumed \/ planned/);});
