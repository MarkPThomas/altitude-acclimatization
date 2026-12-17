import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');

test('Edit Feeling Check-in: bottom of Current, pinned date; Log arbitrary date', () => {
  // Anchors for relocation.
  assert.match(html, /id="edit-day-card" data-tab-panel="current"/);
  assert.match(html, /id="recent-checkins-card" data-tab-panel="log"/);
  assert.match(html, /id="checkin-card" data-tab-panel="log" hidden/);
  const place = app.slice(app.indexOf('function placeCheckinCard'),
    app.indexOf('function setTab'));
  // Current: after Edit day (bottom), retitled, date locked to pin.
  assert.match(place, /\$\('#edit-day-card'\)\?\.after\(card\)/);
  assert.match(place, /summary\.textContent = 'Edit Feeling Check-in'/);
  assert.match(place, /date\.disabled = true/);
  // Log: before Recent check-ins, plain title, date editable.
  assert.match(place, /\$\('#recent-checkins-card'\)\?\.before\(card\)/);
  assert.match(place, /summary\.textContent = 'Feeling check-in'/);
  assert.match(place, /date\.disabled = false/);
  // Routing happens on every tab switch, before visibility toggling.
  const setTab = app.slice(app.indexOf('function setTab'),
    app.indexOf('function setTab') + 600);
  assert.ok(setTab.indexOf('placeCheckinCard(activeTab)') <
    setTab.indexOf("p.hidden = p.dataset.tabPanel !== activeTab"));
  // Pinning (fillDayForm) syncs the feeling date to the pinned day,
  // preserving context and drafts via switchCheckin.
  const fill = app.slice(app.indexOf('function fillDayForm'),
    app.indexOf('function clearDayForm'));
  assert.match(fill, /switchCheckin\(day\.date, ciContext\)/);
  assert.match(sw, /altitude-app-v115/);
});
