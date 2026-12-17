import test from 'node:test'; import assert from 'node:assert';
import fs from 'node:fs';
import { normalizeDay, mergePlannedActual, editDayAltitudes, buildTrip }
  from '../trips.js';
import { buildDayDetail, dayNodes } from '../chart.js';
const seed = JSON.parse(fs.readFileSync(new URL('../trips-seed.json', import.meta.url)));
const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const app = fs.readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const sw = fs.readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
const trip = id => seed.trips.find(t => t.id === id);
const day = (id, n) => trip(id).plannedDays[n - 1];

test('camp and high-point labels are separate fields; legacy label = camp', () => {
  const d = normalizeDay({ label: 'Old camp' });
  assert.equal(d.campLabel, 'Old camp'); assert.equal(d.label, 'Old camp');
  assert.equal(d.highpointLabel, '');
  const e = editDayAltitudes(d, { campLabel: 'New camp', highpointLabel: 'Summit' });
  assert.equal(e.campLabel, 'New camp'); assert.equal(e.highpointLabel, 'Summit');
  assert.equal(e.campLabelSource, 'manual'); assert.equal(e.highpointLabelSource, 'manual');
  const { days } = buildTrip({ name: 'X', rows: [
    { campLabel: 'Camp', highpointLabel: 'Peak', sleepFt: 10000, maxFt: 14000 }] });
  assert.equal(days[0].campLabel, 'Camp'); assert.equal(days[0].highpointLabel, 'Peak');
});

test('merged day + tooltip carry both labels; no (assumed) tag anywhere', () => {
  mergePlannedActual.today = () => '2026-12-17';
  const merged = mergePlannedActual([normalizeDay({ date: '2026-12-12',
    kind: 'planned', sleepFt: 10152, maxFt: 11318, campLabel: 'Leadville',
    campLabelSource: 'spreadsheet', highpointLabel: 'Fremont Pass',
    highpointLabelSource: 'inferred' })], []);
  assert.equal(merged[0].campLabel, 'Leadville');
  assert.equal(merged[0].highpointLabel, 'Fremont Pass');
  const detail = buildDayDetail(merged[0], { solidLines: true });
  assert.match(detail.lines[0], /Sleep: 10,152 ft — Leadville$/);
  assert.match(detail.lines[1], /Highpoint: 11,318 ft — Fremont Pass$/);
  assert.ok(!detail.lines.join(' ').includes('(assumed)'));
  // Provenance internal only: neither tooltip nor day table tags labels.
  const chart = fs.readFileSync(new URL('../chart.js', import.meta.url), 'utf8');
  assert.ok(!chart.includes("' (assumed)'") && !app.includes("' (assumed)'"));
  assert.ok(!detail.title.includes('Leadville')); // places live on their lines
  const nodes = dayNodes(merged);
  assert.equal(nodes.find(n => n.series === 'sleep').label, 'Leadville');
  assert.equal(nodes.find(n => n.series === 'highpoint').label, 'Fremont Pass');
});

test('historical labels: spreadsheet-validated Mexico/Peru, inferred Denali/Africa', () => {
  // Mexico tab Sleep/Max locations, verbatim.
  assert.equal(day('mexico-orizaba', 4).highpointLabel, 'Nevado de Colima');
  assert.equal(day('mexico-orizaba', 4).highpointLabelSource, 'spreadsheet');
  assert.equal(day('mexico-orizaba', 13).highpointLabel, 'Pico de Orizaba');
  assert.equal(day('mexico-orizaba', 7).campLabel, 'Apizaco');
  // Peru tab Sleep/Max locations, verbatim.
  assert.equal(day('peru', 23).campLabel, 'Alpamayo Col Camp');
  assert.equal(day('peru', 23).highpointLabel, 'Alpamayo');
  assert.equal(day('peru', 23).campLabelSource, 'spreadsheet');
  assert.equal(day('peru', 8).highpointLabel, 'Rainbow Mtn');
  // Denali: West Buttress camps inferred from altitudes; summit validated.
  assert.match(day('denali', 5).campLabel, /Kahiltna Base Camp/);
  assert.match(day('denali', 9).campLabel, /14,200 ft camp/);
  assert.match(day('denali', 16).campLabel, /17,200 ft High Camp/);
  assert.equal(day('denali', 9).campLabelSource, 'inferred');
  assert.equal(day('denali', 18).highpointLabel, 'Denali summit');
  assert.equal(day('denali', 18).highpointLabelSource, 'spreadsheet');
  // Africa: Meru/Kili/Kenya sequence from the Africa tab + altitudes.
  assert.equal(day('africa', 13).highpointLabel, 'Mt Meru');
  assert.equal(day('africa', 19).highpointLabel, 'Kili/Uhuru Peak');
  assert.equal(day('africa', 19).campLabel, 'Barafu Base Camp');
  assert.equal(day('africa', 19).campLabelSource, 'inferred');
  assert.equal(day('africa', 29).highpointLabel, 'Nelion/Batian Summits');
  // Every historical day with a place carries provenance.
  for (const id of ['denali', 'peru', 'mexico-orizaba', 'africa'])
    for (const d of trip(id).plannedDays) {
      if (d.campLabel) assert.ok(d.campLabelSource, `${id} ${d.dayIndex} camp src`);
      if (d.highpointLabel) assert.ok(d.highpointLabelSource, `${id} ${d.dayIndex} high src`);
    }
});

test('Edit Day + Builder expose separate camp/high-point inputs; table shows both', () => {
  assert.match(html, /name="campLabel"/); assert.match(html, /name="highpointLabel"/);
  assert.match(app, /data-f="campLabel"/); assert.match(app, /data-f="highpointLabel"/);
  assert.match(app, /● ' \+ camp/); assert.match(app, /▲ ' \+ high/);
});

test('core load functions defined (init must not die at refresh)', () => {
  for (const fn of ['render', 'refresh', 'loadTripSeed', 'applyTripMigration', 'wireTitleEdit'])
    assert.match(app, new RegExp(`function ${fn}\\(`), fn);
  // Existing DBs get label backfill, not only empty-DB seed.
  assert.match(app, /await loadTripSeed\(\); \} catch/);
  assert.match(app, /patch\.highpointLabel = sd\.highpointLabel/);
});

test('sw version bumped', () => assert.ok(sw.includes('altitude-app-v105')));
