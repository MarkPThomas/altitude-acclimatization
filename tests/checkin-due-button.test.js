import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('"Do it now" opens the check-in form (Mark Dec 17)', () => {
  // Banner is outside the tab panels; the form is on Current Trip below graphs/Edit day,
  // so the handler must switch tabs before scrolling or it looks dead.
  assert.match(html, /id="checkin-card" data-tab-panel="current"/);
  const handler = app.match(/banner\.querySelectorAll\('\[data-due\]'\)[\s\S]*?\}\); \}\);/)[0];
  assert.match(handler, /switchCheckin\(localDateStr\(\), b\.dataset\.due\)/);
  assert.ok(handler.indexOf("setTab('current')") > -1, 'switches to Current Trip');
  assert.ok(handler.indexOf("setTab('current')") < handler.indexOf("$('#checkin-card').scrollIntoView"),
    'tab switch before scroll (form unhidden first)');
  assert.match(app, /function switchCheckin[\s\S]*?loadCheckinForm\(date, context\)/); // renders saved/draft
  assert.match(handler, /#checkin-fold'\); if \(fold\) fold\.open = true/);
  assert.match(handler, /#checkin-card'\)\.scrollIntoView/);
  assert.match(handler, /#checkin-items button'\)\?\.focus\(\{ preventScroll: true \}\)/);
});
