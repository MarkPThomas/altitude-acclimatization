import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');

test('Garmin sync + activity import grouped in one Garmin section', () => {
  assert.ok(!html.includes('Garmin activity import (offline)'), 'separate Garmin card gone');
  const garmin = html.slice(html.indexOf('id="garmin-section"'));
  const section = garmin.slice(0, garmin.indexOf('</section>'));
  for (const id of ['garmin-connect', 'garmin-json-import', 'activity-import', 'activity-status', 'activities'])
    assert.ok(section.includes(`id="${id}"`), `${id} inside Garmin section`);
  assert.equal((html.match(/>Garmin<\/h3>/g) || []).length, 1, 'one Garmin heading');
});

test('Strava and Garmin headings carry their service icons', () => {
  assert.match(html, /id="strava-section"><h3><svg class="service-icon"[^>]*>.*#fc4c02.*<\/svg>Strava<\/h3>/);
  assert.match(html, /id="garmin-section"><h3><svg class="service-icon"[^>]*>.*#007cc3.*<\/svg>Garmin<\/h3>/);
  assert.match(css, /\.service-icon\{width:22px;height:22px/);
  assert.match(css, /\.service h3\{display:flex;align-items:center/);
});

test('sw version bumped', () => assert.ok(sw.includes('altitude-app-v120')));
