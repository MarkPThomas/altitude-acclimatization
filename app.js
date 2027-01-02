import { parseGarminDailyJson } from './connect.js';
import { backendEnabled, backendUnavailableNotice, probeBackend,
         readLastSync, lastSyncLine } from './backend-sync.js';
import { simulate, piQuality } from './model.js';
import { createAppStore, newId, entriesToCsv, parseCsv, normalizeEntry } from './store.js';
import { SyncEngine, Outbox, indexedDbStorage } from './sync.js';
const syncEngine = new SyncEngine({ outbox: new Outbox(indexedDbStorage('altitude-app-sync')) });
syncEngine.init().catch(() => {});
import { drawChart, drawTripChart, drawFeelingChart, drawSpo2Chart,
         drawStrainChart, panelTooltip, limitTooltip,
         normalizeLayers, FEELING_CATEGORIES, displayWindow, daySliderX, clampDateRange, panDateRange,
         indexAtSliderX, tooltipLeft, tooltipTop, tooltipFlag } from './chart.js';
import { normalizeTrip, normalizeDay, mergePlannedActual, modelForDays,
         entriesForDate, applyActivityToDay, exportBundle, parseBundle, warpedTripModel,
         tripDisplayName, renameTrip, editDayAltitudes, buildTrip, viewerTrips, selectorTrips,
         currentTrips, startCurrentTrip, completeTrip, migrateTrips,
         normalizeTripKind } from './trips.js';
import { parseActivityFile } from './importers.js';
import { seedActualsToApply } from './seed-actuals.js';
import { suggestedStampKind, applyStamp } from './stamp.js';
import { seedGarminMerges } from './seed-garmin.js';
import { seedSpo2ToApply } from './seed-spo2.js';
import { detectBarometer, readBarometerOnce, readGpsAltitude,
         pressureToAltitudeM } from './altimeter.js';
import { normalizeUnitSystem, toggleUnitSystem, unitLabels, formatAltitudeFt,
         formatAltitudeM, formatAltitudePairFt, ftToAltitudeInput,
         altitudeInputToFt, convertAltitudeInput } from './units.js';
import { GRAPH_FIELDS, dayEditGraphValues, applyDayEditGraph } from './day-edit.js';
import { CONTEXTS, CHECKIN_ITEMS, itemsForContext, scoreCheckin, normalizeCheckin,
         normalizePromptTimes, dueCheckins, suggestedContext, altitudeForDate,
         checkinsForDate, checkinsToCsv, isCheckinCsvHeader, localDateStr,
         findCheckinFor, checkinFillState, mergeSyncedWatchFields,
         WATCH_FIELDS } from './checkins.js';

const store = createAppStore();
const $ = s => document.querySelector(s);
let entries = [], trips = [], days = [], activities = [], checkins = [];
// Selected trip + chart layers are remembered (localStorage + settings store).
let currentTripId = localStorage.getItem('altitude-trip-id') || null;
let viewerTripId = localStorage.getItem('altitude-viewer-trip-id') || null;
let activeTab = localStorage.getItem('altitude-tab') || 'current';
let layers = normalizeLayers(JSON.parse(localStorage.getItem('altitude-layers') || 'null'));
// No Planned-nodes toggle (redundant with hollow Sleep/Highpoint samples,
// Mark Dec 17): planned always on so hollow nodes + faint original SA/CA
// can't be stranded off by an old saved pref. Likewise no Feeling
// checkbox (redundant with the mode radios): panel always on.
layers = { ...layers, planned: true, symptoms: true };
if (!localStorage.getItem('altitude-panels-default-on')) { layers={...layers,spo2Morning:true,spo2Midday:true,spo2Evening:true,watch:true}; localStorage.setItem('altitude-panels-default-on','1'); }
// AA visible by default (Mark, Dec 15): one-time flip for saved prefs
// that had it off under the old default; toggle still respected after.
if (!localStorage.getItem('altitude-aa-default-on')) {
  layers = { ...layers, aa: true };
  localStorage.setItem('altitude-aa-default-on', '1');
}
function syncLayerInputs() {
  document.querySelectorAll('[data-layer]').forEach(el => { el.checked = !!layers[el.dataset.layer]; });
}
// Viewer legend is static grouped markup (points row / derived row,
// one style per curve — Mark, Dec 17); its checkboxes share data-layer
// with Current Trip, syncLayerInputs keeps every copy in step.
async function persistGraphPrefs() {
  localStorage.setItem('altitude-layers', JSON.stringify(layers));
  if (currentTripId) localStorage.setItem('altitude-trip-id', currentTripId);
  try { await store.settings.put({ id: 'graph-prefs', layers, tripId: currentTripId }); } catch { /* localStorage kept */ }
}
let promptTimes = normalizePromptTimes();
let units = normalizeUnitSystem(localStorage.getItem('altitude-units'));
const fmtAlt = ft => formatAltitudeFt(ft, units);
function applyUnitsUI() {
  const l = unitLabels(units);
  $('#units-toggle').textContent = `${l.system} · ${l.altitude}`;
  document.querySelectorAll('.alt-unit').forEach(el => el.textContent = l.altitude);
}
async function setUnits(next, { convertInputs = true } = {}) {
  const prev = units; units = normalizeUnitSystem(next);
  if (convertInputs && prev !== units)
    document.querySelectorAll('[data-altitude-input]').forEach(el => {
      if (el.value !== '') el.value = convertAltitudeInput(el.value, prev, units); });
  localStorage.setItem('altitude-units', units);
  applyUnitsUI(); render(); renderCheckinForm();
  try { await store.settings.put({ id: 'units', units }); } catch { /* localStorage kept */ }
}
$('#units-toggle').onclick = () => setUnits(toggleUnitSystem(units));
applyUnitsUI();
let ciContext = 'morning', ciAnswers = {}, ciEditingId = null, ciAltitudeTouched = false;
let ciLoaded = null; // snapshot of the saved record in the form (provenance)
const ciDrafts = new Map(); // unsaved date|context -> form snapshot
const notifiedDue = new Set();
const esc = s => String(s ?? '').replace(/[&<>"']/g,
  c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const params = () => ({ correctedDecay: true }); // corrected decay is the model; no toggle (Mark Dec 17)
// Day-node query (Mark, Dec 15): hover/tap a sleep/highpoint node for its
// day detail, click/tap pins the tooltip/slider (no persistent readout block). Derived
// SA/CA/AA are smooth with no nodes. Keyboard: arrows move, Enter pins.
const pinnedDay = { 'trip-chart': null, 'viewer-chart': null };
let viewerHoverDay = null; // Trip Viewer hover slice (own state)
let feelingMode = localStorage.getItem('altitude-feeling-mode') === 'individual'
  ? 'individual' : 'stacked';
let feelingCats = JSON.parse(localStorage.getItem('altitude-feeling-cats') || '{}');
let lastMerged = [], hoverDay = null, pinnedPanel = null;
let fullMerged = [], dateRange = null;
const selectedPinned = () => pinnedDay['trip-chart'] != null;
// Pinned slice wins over hover (Mark, Dec 17): once pinned it stays
// put regardless of cursor until clicked again to unpin.
// Pin fills Edit day form (Mark, Dec 17): click day freezes cursor and
// fills date/altitudes + graph fields; click again unpins, empties form.
let dayFormSnapshot = {};
function fillDayForm(idx) {
  const day = lastMerged[idx]; if (!day?.date) return;
  const form = $('#day-form'); if (!form) return;
  const set = (name, v) => { if (form.elements[name]) form.elements[name].value = v ?? ''; };
  set('date', day.date); set('campLabel', day.campLabel || day.label || '');
  set('highpointLabel', day.highpointLabel || '');
  set('sleepAlt', ftToAltitudeInput(day.sleepFt, units));
  set('maxAlt', ftToAltitudeInput(day.maxFt, units));
  set('kind', day.hasActual ? 'actual' : 'planned');
  set('source', ['manual', 'garmin', 'phone'].includes(day.source) ? day.source : 'manual');
  set('hours', day.hours ?? 8); set('notes', day.notes || day.actual?.notes || '');
  const graph = dayEditGraphValues({ date: day.date, entries, checkins });
  for (const f of GRAPH_FIELDS) set(f, graph[f]);
  dayFormSnapshot = { ...graph };
  // Pinned slice drives Edit Feeling Check-in at the bottom of Current
  // Trip (Mark, Dec 17): retroactive feeling entry for that date.
  // Arbitrary-date entry stays on Log, where the date is editable.
  if ($('#checkin-date') && $('#checkin-date').value !== day.date)
    switchCheckin(day.date, ciContext);
}
function clearDayForm() {
  const form = $('#day-form'); if (!form) return;
  form.reset();
  for (const el of form.elements) if ('value' in el) el.value = '';
  dayFormSnapshot = {};
}
// Start/end clip controller (Mark, Dec 17): shared by Current Trip and
// Trip Viewer. Drag handles to clip/zoom, drag the selected window
// itself left-right to slide the zoom across days, double-click or
// Reset for full trip. Each view keeps its own range state.
let viewerFullMerged = [], viewerDateRange = null, viewerRangeTripId = null;
function makeRangeController(prefix, getFull, getRange, applyRange) {
  const el = id => $('#' + prefix + id);
  function updateUI() {
    const full = getFull(), n = full.length, box = el('date-range');
    if (!box) return;
    box.hidden = !n; if (!n) return;
    const range = clampDateRange(getRange() || { start: 0, end: n - 1 }, n);
    const pct = i => n === 1 ? 50 : i / (n - 1) * 100;
    el('range-window').style.left = pct(range.start) + '%';
    el('range-window').style.width =
      Math.max(2, pct(range.end) - pct(range.start)) + '%';
    for (const [id, i] of [['range-start', range.start],
                           ['range-end', range.end]]) {
      const h = el(id); h.style.left = pct(i) + '%';
      h.setAttribute('aria-valuemin', '0');
      h.setAttribute('aria-valuemax', String(n - 1));
      h.setAttribute('aria-valuenow', String(i));
      h.setAttribute('aria-valuetext', full[i]?.date || ''); }
    el('range-min').textContent = full[0]?.date || '';
    el('range-max').textContent = full[n - 1]?.date || '';
    el('range-selected').textContent =
      (range.start === 0 && range.end === n - 1) ? 'Full trip'
      : `${full[range.start]?.date} \u2192 ${full[range.end]?.date}`;
  }
  let drag = null;
  const idxAt = x => { const r = el('range-track').getBoundingClientRect();
    return Math.round((x - r.left) / Math.max(1, r.width)
      * (getFull().length - 1)); };
  const bind = (id, mode) => { const h = el(id); if (!h) return;
    h.addEventListener('pointerdown', e => {
      drag = { mode, x: e.clientX,
        range: clampDateRange(getRange(), getFull().length) };
      h.setPointerCapture(e.pointerId); e.preventDefault(); });
    h.addEventListener('pointermove', e => {
      if (!drag || drag.mode !== mode) return;
      const n = getFull().length, i = idxAt(e.clientX);
      if (mode === 'start')
        applyRange({ start: Math.min(i, drag.range.end - 1),
                     end: drag.range.end });
      else if (mode === 'end')
        applyRange({ start: drag.range.start,
                     end: Math.max(i, drag.range.start + 1) });
      else { const r = el('range-track').getBoundingClientRect();
        applyRange(panDateRange(drag.range,
          (e.clientX - drag.x) / r.width * (n - 1), n)); } });
    const endDrag = () => drag = null;
    h.addEventListener('pointerup', endDrag);
    h.addEventListener('pointercancel', endDrag);
    h.addEventListener('keydown', e => {
      if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
      const d = e.key === 'ArrowLeft' ? -1 : 1, range = getRange();
      e.preventDefault();
      if (mode === 'start')
        applyRange({ start: range.start + d, end: range.end });
      else if (mode === 'end')
        applyRange({ start: range.start, end: range.end + d });
      else applyRange(panDateRange(range, d, getFull().length)); }); };
  bind('range-start', 'start'); bind('range-end', 'end');
  bind('range-window', 'pan');
  el('date-range-reset').onclick =
    () => applyRange({ start: 0, end: getFull().length - 1 });
  el('range-track').addEventListener('dblclick',
    () => applyRange({ start: 0, end: getFull().length - 1 }));
  return { updateUI };
}
const currentRangeCtl = makeRangeController('',
  () => fullMerged, () => dateRange, r => setDateRange(r));
const viewerRangeCtl = makeRangeController('viewer-',
  () => viewerFullMerged, () => viewerDateRange, r => {
    viewerDateRange = clampDateRange(r, viewerFullMerged.length);
    pinnedDay['viewer-chart'] = null; viewerHoverDay = null;
    $('#viewer-tooltip').hidden = true; renderViewer(); });
function updateRangeUI() { currentRangeCtl.updateUI(); }
function setDateRange(r){dateRange=clampDateRange(r,fullMerged.length);
 hoverDay=null;pinnedDay['trip-chart']=null;pinnedPanel=null;clearDayForm();renderTrip();}
function drawPanels() {
  const selectedIndex = pinnedDay['trip-chart'] ?? hoverDay;
  const common = { selectedIndex, selectedPinned: selectedPinned(),
    today: localDateStr() };
  // Panel 4 always visible when trip data exists (Mark Dec 17): no
  // saved pref may hide it — disclaimer shows until feeling data lands.
  const feelingVisible = !!lastMerged.length;
  // Unhide ALL panels first (v65): a throw in one panel's draw must
  // never strand a later panel hidden — Feeling stayed invisible
  // that way. Each draw is isolated for the same reason.
  const oWrap = $('#spo2-subplot'), sWrap = $('#strain-subplot'),
    fWrap = $('#feeling-subplot');
  oWrap.hidden = sWrap.hidden = !lastMerged.length;
  fWrap.hidden = !feelingVisible;
  const safe = fn => { try { fn(); } catch (e) { console.error(e); } };
  if (!oWrap.hidden) safe(() =>
    drawSpo2Chart($('#spo2-chart'), lastMerged, entries,
      { checkins, layers, showWatch: layers.watch,
        showDateAxis: true, showTodayLabel: false, ...common }));
  if (!sWrap.hidden) safe(() =>
    drawStrainChart($('#strain-chart'), lastMerged, entries,
      { checkins, showDateAxis: true, showTodayLabel: !feelingVisible, ...common }));
  if (!fWrap.hidden) safe(() =>
    drawFeelingChart($('#feeling-chart'), lastMerged, checkins,
      { feelingMode, feelingCategories: feelingCats,
        showDateAxis: true, ...common }));
  updateDaySlider();
}
const drawFeeling = drawPanels;
// Vertical day slider (Mark, Dec 15): one draggable scrub line + day-label
// handle spanning ALL stacked panels (altitude/feeling/blood), synced
// with hover/pin on any panel. Tooltip/pin only — no readout text block.
function updateDaySlider() {
  const wrap = $('#stacked-panels'), slider = $('#day-slider');
  const handle = $('#day-slider-handle'), line = $('#day-slider-line');
  const geom = $('#trip-chart')._chartGeom;
  const idx = pinnedDay['trip-chart'] ?? hoverDay;
  if (!geom || !lastMerged.length || idx == null) { slider.hidden = true; return; }
  const canvasRect = $('#trip-chart').getBoundingClientRect();
  const wrapRect = wrap.getBoundingClientRect();
  const x = canvasRect.left - wrapRect.left
    + daySliderX(idx, geom.n, geom.pad.l, geom.iw);
  slider.hidden = false;
  line.style.left = x + 'px'; handle.style.left = x + 'px';
  const date = lastMerged[idx]?.date || `Day ${idx + 1}`;
  line.classList.toggle('pinned', selectedPinned());
  handle.textContent = (selectedPinned() ? '📌 ' : '') + date.slice(5);
  handle.setAttribute('aria-valuemax', String(lastMerged.length - 1));
  handle.setAttribute('aria-valuenow', String(idx));
  handle.setAttribute('aria-valuetext', date);
}
function setSliderDay(idx, { pin = false } = {}) {
  if (!lastMerged.length) return;
  const i = Math.min(lastMerged.length - 1, Math.max(0, idx));
  hoverDay = i;
  if (pin) { pinnedDay['trip-chart'] = i; fillDayForm(i); }
  drawPanels(); renderTrip();
}
{
  const handle = $('#day-slider-handle');
  let dragging = false;
  const dayAtClientX = clientX => {
    const geom = $('#trip-chart')._chartGeom; if (!geom) return null;
    const r = $('#trip-chart').getBoundingClientRect();
    return indexAtSliderX(clientX - r.left, geom.n, geom.pad.l, geom.iw);
  };
  handle.addEventListener('pointerdown', ev => {
    dragging = true; handle.setPointerCapture(ev.pointerId);
    const i = dayAtClientX(ev.clientX); if (i != null) setSliderDay(i);
    ev.preventDefault();
  });
  handle.addEventListener('pointermove', ev => {
    if (!dragging) return;
    const i = dayAtClientX(ev.clientX); if (i != null && i !== hoverDay) setSliderDay(i);
  });
  const end = ev => { if (!dragging) return; dragging = false;
    const i = dayAtClientX(ev.clientX); if (i != null) setSliderDay(i, { pin: true }); };
  handle.addEventListener('pointerup', end);
  handle.addEventListener('pointercancel', end);
  handle.addEventListener('keydown', ev => {
    const cur = pinnedDay['trip-chart'] ?? hoverDay ?? 0;
    if (ev.key === 'ArrowLeft') { setSliderDay(cur - 1, { pin: true }); ev.preventDefault(); }
    if (ev.key === 'ArrowRight') { setSliderDay(cur + 1, { pin: true }); ev.preventDefault(); }
  });
}
$('#feeling-categories').innerHTML = FEELING_CATEGORIES.map(c =>
  `<label><input type="checkbox"
   data-feeling-cat="${c.key}" ${feelingCats[c.key] !== false ? 'checked' : ''}
   style="width:auto"> <span class="legend-swatch area" data-feeling-swatch="${c.key}" style="--sw:${c.color};--sww:2px" aria-hidden="true"></span> ${esc(c.label)}</label>`).join('');
document.querySelectorAll('[data-feeling-cat]').forEach(el =>
  el.addEventListener('change', () => {
    feelingCats = { ...feelingCats, [el.dataset.feelingCat]: el.checked };
    localStorage.setItem('altitude-feeling-cats', JSON.stringify(feelingCats));
    drawFeeling();
  }));
document.querySelectorAll('[name="feeling-mode"]').forEach(el => {
  el.checked = el.value === feelingMode;
  el.addEventListener('change', () => {
    if (!el.checked) return;
    feelingMode = el.value;
    localStorage.setItem('altitude-feeling-mode', feelingMode);
    drawFeeling();
  });
});
// Merged stacked chart (gDoc Dec 16): hover ANYWHERE in any panel snaps
// to nearest day, matched line in all panels (dashed hover / solid
// pinned), tooltip = hovered panel only, max 4 lines. Click day pins,
// click same day / pinned tooltip unpins.
// Tooltip node swatch (Mark, Dec 17): inline SVG colored/filled exactly
// as the node is drawn in the graph (SpO2 orb time color / red suspect X,
// HRV diamond + resting-HR circle strain color, hollow/half/filled),
// replacing the line's plain text glyph so hover lines match nodes.
let ttSwatchSeq = 0;
function ttSwatchSvg(s) {
  if (!s || !/^#[0-9a-f]{3,8}$/i.test(s.color || '')) return '';
  const c = s.color, id = `tt-sw-${++ttSwatchSeq}`;
  const shape = s.shape === 'diamond'
    ? '<polygon points="7,1 13,7 7,13 1,7"/>'
    : s.shape === 'triangle'
    ? '<polygon points="7,1.5 12.5,12 1.5,12"/>'
    : '<circle cx="7" cy="7" r="5.5"/>';
  let inner;
  // Derived-curve swatch (SA/CA/AA): line sample in graph color,
  // thickness and opacity (Mark, Dec 17).
  if (s.shape === 'line' || s.pattern === 'line')
    inner = `<path d="M1 7 L13 7" stroke="${c}" stroke-width="${Math.min(4, s.width || 2)}" stroke-linecap="round" opacity="${s.alpha ?? 1}" fill="none"/>`;
  else
  if (s.shape === 'cross' || s.pattern === 'cross')
    inner = `<path d="M2 2 L12 12 M12 2 L2 12" stroke="${c}" stroke-width="2.4" fill="none"/>`;
  else if (s.pattern === 'hollow')
    inner = `<g fill="none" stroke="${c}" stroke-width="2">${shape}</g>`;
  else if (s.pattern === 'half')
    inner = `<clipPath id="${id}"><rect x="0" y="0" width="7" height="14"/></clipPath>`
      + `<g fill="${c}" clip-path="url(#${id})">${shape}</g>`
      + `<g fill="none" stroke="${c}" stroke-width="2">${shape}</g>`;
  else
    inner = `<g fill="${c}" stroke="#101418" stroke-width="1">${shape}</g>`;
  return `<svg class="tt-swatch" width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">${inner}</svg>`;
}
const detailHtml = d => { d = limitTooltip(d); return d
  ? `<div class="tt-title">${esc(d.title)}</div>`
    + d.lines.map((l, i) => {
        const svg = ttSwatchSvg(d.swatches?.[i]);
        // Swatch replaces the leading glyph + space in the line text.
        return `<div>${svg ? svg + esc(l.replace(/^\S\s/, ''))
          : esc(l)}</div>`;
      }).join('') : ''; };
function panelDetail(panel, idx) {
  const day = lastMerged[idx]; if (!day) return null;
  return panelTooltip(panel, day, { entries, checkins, layers,
    dates: lastMerged.map(d => d.date ?? null),
    altitudeDetail: ($('#trip-chart')._dayDetails || [])[idx] });
}
// Shared tooltip placement (Mark, Dec 17): wide screens keep the
// floating box beside the slice (flip left at the right edge);
// phone widths (<=640px panel) switch to the compact flag pinned
// to the panel edge away from the finger, pointer on the slice.
function placeTooltip(tooltip, canvas, anchorX, clientY) {
  const r = canvas.getBoundingClientRect();
  const mobile = r.width <= 640;
  tooltip.classList.toggle('flag', mobile);
  if (mobile) {
    const f = tooltipFlag(anchorX, clientY - r.top,
      tooltip.offsetWidth, tooltip.offsetHeight,
      r.width, canvas.clientHeight);
    tooltip.dataset.side = f.side;
    tooltip.style.setProperty('--pole-x', f.poleX + 'px');
    tooltip.style.left = f.left + 'px';
    tooltip.style.top = f.top + 'px';
    return;
  }
  delete tooltip.dataset.side;
  tooltip.style.left = tooltipLeft(anchorX, tooltip.offsetWidth,
    r.width) + 'px';
  tooltip.style.top = tooltipTop(clientY - r.top,
    tooltip.offsetHeight, canvas.clientHeight) + 'px';
}
function showPanelTooltip(tooltip, canvas, panel, idx, clientX, clientY, geomKey) {
  const d = panelDetail(panel, idx); if (!d) { tooltip.hidden = true; return; }
  const r = canvas.getBoundingClientRect();
  tooltip.innerHTML = detailHtml(d); tooltip.hidden = false;
  tooltip.classList.toggle('pinned',
    pinnedDay['trip-chart'] === idx && pinnedPanel === panel);
  // Anchor to the slice, flip left when right side lacks room (Mark,
  // Dec 17) — never clamp over the graph/slice at the right edge.
  const g = geomKey && canvas[geomKey];
  const anchorX = g ? daySliderX(idx, g.n, g.pad.l, g.iw)
    : clientX - r.left;
  placeTooltip(tooltip, canvas, anchorX, clientY);
}
function hideTooltipsExcept(keep) {
  document.querySelectorAll('.node-tooltip').forEach(t => {
    if (t !== keep) { t.hidden = true; t.classList.remove('pinned'); } });
}
function unpin() {
  // Hover resumes from the pinned day; next pointermove takes over.
  hoverDay = pinnedDay['trip-chart'];
  pinnedDay['trip-chart'] = null; pinnedPanel = null; clearDayForm();
  hideTooltipsExcept(null); drawPanels(); renderTrip();
}
// Touch: tap pins; drag scrubs (Mark, Dec 17). A quick tap toggles
// the pin. A horizontal drag scrubs immediately — cancelling every
// pre-hold move made touch-drag do nothing at all (tap pinned, drag
// dead). A vertical-dominant move still cancels so page scroll wins
// (CSS touch-action:pan-y; pointercancel ends hover), and holding
// ~350ms without moving also enters hover. Release after a scrub
// ends it without pinning.
// Mouse/pen: move hovers, click (down+up without dragging) pins, and
// click-drag scrubs (Mark, Dec 17 — pinning on pointerdown froze the
// slice, so a drag did nothing). A drag scrubs the hover slice, or
// moves the pinned slice if one is pinned; releasing a drag never
// toggles the pin. While a press/touch is active, move/up are also
// heard on window (deduped per event) so an overlay or a failed
// pointer capture can never strand the drag.
// Mouse-event fallback (Mark, Dec 17: Chrome mouse hold-drag still
// dead, click pins): pointerdown is NOT preventDefaulted, so Chrome
// also fires compatibility mouse events. They are ignored while
// pointer events are flowing (timestamp guards), but if pointermove
// never arrives during a held press, mousemove scrubs instead —
// the drag cannot be stranded by a dead pointermove stream.
const LONG_PRESS_MS = 350, TOUCH_SLOP_PX = 10, MOUSE_SLOP_PX = 4;
function attachChartPointer(canvas, { dayAt, hover, tapPin, hoverEnd }) {
  let touch = null, press = null;
  let lastPointerDownAt = 0, lastPointerMoveAt = 0;
  const endTouch = (ev, isUp) => {
    if (!touch || ev.pointerId !== touch.id) return;
    const t = touch; touch = null; clearTimeout(t.timer);
    if (t.cancelled) return;
    if (t.scrubbing) { hoverEnd(); return; }
    if (isUp && Date.now() - t.at < LONG_PRESS_MS) {
      const idx = dayAt(ev); if (idx != null) tapPin(idx, ev);
    }
  };
  const endPress = (ev, isUp) => {
    if (!press || ev.pointerId !== press.id) return;
    const wasDragging = press.dragging; press = null;
    if (!isUp) { if (wasDragging) hoverEnd(); return; }
    if (!wasDragging) { // click: toggle pin at the release day
      const idx = dayAt(ev); if (idx != null) tapPin(idx, ev);
      return;
    }
    // Drag release: scrubbed slice stays; no pin toggle. If the drag
    // ended outside the canvas, treat it as leaving the graph.
    const r = canvas.getBoundingClientRect();
    if (ev.clientX < r.left || ev.clientX > r.right
        || ev.clientY < r.top || ev.clientY > r.bottom) hoverEnd();
  };
  const onMove = ev => {
    if (ev.pointerType !== 'touch') {
      if (ev.pointerId !== 'mouse-fallback') lastPointerMoveAt = Date.now();
      // Button held over the canvas but the press was never recorded
      // (pointerdown landed on an overlay): adopt it as a drag.
      if (!press && ev.target === canvas && (ev.buttons & 1)) {
        press = { id: ev.pointerId, x: ev.clientX, y: ev.clientY,
          dragging: true };
      }
      if (press && ev.pointerId === press.id) {
        if (!press.dragging && Math.hypot(ev.clientX - press.x,
            ev.clientY - press.y) > MOUSE_SLOP_PX) press.dragging = true;
        if (press.dragging) {
          ev.preventDefault(); // no text selection while scrubbing
          const idx = dayAt(ev); if (idx != null) hover(idx, ev, true);
          return;
        }
      }
      if (ev.target !== canvas) return; // plain hover is canvas-only
      const idx = dayAt(ev); if (idx != null) hover(idx, ev);
      return;
    }
    if (!touch || ev.pointerId !== touch.id || touch.cancelled) return;
    if (!touch.scrubbing) {
      const dx = ev.clientX - touch.x, dy = ev.clientY - touch.y;
      if (Math.hypot(dx, dy) <= TOUCH_SLOP_PX) return;
      clearTimeout(touch.timer);
      // Horizontal-dominant = scrub the slice; vertical = page scroll.
      if (Math.abs(dx) < Math.abs(dy)) { touch.cancelled = true; return; }
      touch.scrubbing = true;
      try { canvas.setPointerCapture(ev.pointerId); } catch { /* noop */ }
    }
    ev.preventDefault();
    const idx = dayAt(ev); if (idx != null) hover(idx, ev, true);
  };
  const onUp = ev => {
    if (ev.pointerType === 'touch') endTouch(ev, true);
    else endPress(ev, true);
  };
  const onCancel = ev => {
    if (ev.pointerType === 'touch') endTouch(ev, false);
    else endPress(ev, false);
  };
  // Canvas hears it first and marks the event; window is the fallback
  // for moves/releases that land on an overlay or outside the canvas.
  const mark = fn => ev => { ev.__altChartHandled = true; fn(ev); };
  const fallback = fn => ev => { if (!ev.__altChartHandled) fn(ev); };
  canvas.addEventListener('contextmenu', ev => ev.preventDefault());
  canvas.addEventListener('dragstart', ev => ev.preventDefault());
  canvas.addEventListener('pointerdown', ev => {
    if (ev.pointerType !== 'touch') {
      if (ev.button !== 0) return; // primary button / pen contact only
      // No preventDefault: it would suppress the compatibility mouse
      // events the fallback below relies on (and canvas focus for
      // arrow keys). Selection/drag hijack is already blocked by
      // user-select:none CSS + the dragstart guard above.
      lastPointerDownAt = lastPointerMoveAt = Date.now();
      press = { id: ev.pointerId, x: ev.clientX, y: ev.clientY,
        dragging: false };
      // Capture so the scrub keeps tracking outside the canvas edge.
      try { canvas.setPointerCapture(ev.pointerId); } catch { /* noop */ }
      return;
    }
    touch = { id: ev.pointerId, x: ev.clientX, y: ev.clientY,
      at: Date.now(), scrubbing: false, cancelled: false, timer: null };
    touch.timer = setTimeout(() => {
      if (!touch || touch.cancelled || touch.scrubbing) return;
      touch.scrubbing = true;
      const idx = dayAt(ev); if (idx != null) hover(idx, ev, true);
    }, LONG_PRESS_MS);
  });
  canvas.addEventListener('pointermove', mark(onMove));
  canvas.addEventListener('pointerup', mark(onUp));
  canvas.addEventListener('pointercancel', mark(onCancel));
  if (typeof window !== 'undefined') {
    window.addEventListener('pointermove', fallback(onMove));
    window.addEventListener('pointerup', fallback(onUp));
    window.addEventListener('pointercancel', fallback(onCancel));
  }
  // Compatibility mouse-event fallback: only acts when pointer
  // events are not flowing, so it can never double-pin or double-
  // scrub alongside a healthy pointer stream.
  const asMouse = ev => ({ pointerType: 'mouse',
    pointerId: 'mouse-fallback', button: ev.button,
    buttons: ev.buttons, clientX: ev.clientX, clientY: ev.clientY,
    target: ev.target, preventDefault: () => ev.preventDefault() });
  canvas.addEventListener('mousedown', ev => {
    if (ev.button !== 0 || press) return;
    if (Date.now() - lastPointerDownAt < 1000) return; // pointer path
    press = { id: 'mouse-fallback', x: ev.clientX, y: ev.clientY,
      dragging: false };
  });
  const mouseMove = ev => {
    if (ev.__altMouseHandled) return; ev.__altMouseHandled = true;
    if (press?.id === 'mouse-fallback') { onMove(asMouse(ev)); return; }
    // Held press recorded via pointerdown but no pointermove since:
    // scrub from mousemove once the pointer stream is clearly dead.
    if (press && (ev.buttons & 1)
        && Date.now() - lastPointerMoveAt > 80) {
      press.id = 'mouse-fallback'; onMove(asMouse(ev));
    }
  };
  canvas.addEventListener('mousemove', mouseMove);
  const mouseUp = ev => {
    if (!press) return; // pointerup already ended it (healthy path)
    // Pointerup never arrived: adopt the press so release still
    // ends the drag / toggles the pin exactly once.
    press.id = 'mouse-fallback'; endPress(asMouse(ev), true);
  };
  canvas.addEventListener('mouseup', mouseUp);
  if (typeof window !== 'undefined') {
    window.addEventListener('mousemove', mouseMove);
    window.addEventListener('mouseup', mouseUp);
  }
  canvas.addEventListener('pointerleave', ev => {
    if (ev.pointerType !== 'touch' && !press) hoverEnd();
  });
}
function attachMergedPanel(canvasId, tooltipId, panel, geomKey) {
  const canvas = $(canvasId), tooltip = $(tooltipId);
  if (!canvas || !tooltip) return;
  const dayAt = ev => { const r = canvas.getBoundingClientRect();
    const g = canvas[geomKey]; if (!g) return null;
    return indexAtSliderX(ev.clientX - r.left, g.n, g.pad.l, g.iw); };
  attachChartPointer(canvas, { dayAt,
    hover: (idx, ev, drag) => {
      // Pinned slice frozen against plain hover; a drag scrubs it.
      if (pinnedDay['trip-chart'] != null && !drag) return;
      if (pinnedDay['trip-chart'] != null && drag
          && pinnedDay['trip-chart'] !== idx) {
        pinnedDay['trip-chart'] = idx; pinnedPanel = panel;
        fillDayForm(idx);
      }
      if (idx !== hoverDay) { hoverDay = idx; drawPanels(); renderTrip(); }
      hideTooltipsExcept(tooltip);
      showPanelTooltip(tooltip, canvas, panel, idx, ev.clientX, ev.clientY, geomKey);
    },
    tapPin: (idx, ev) => {
      if (pinnedDay['trip-chart'] === idx && pinnedPanel === panel) { unpin(); return; }
      pinnedDay['trip-chart'] = idx; pinnedPanel = panel; hoverDay = idx; fillDayForm(idx);
      drawPanels(); renderTrip();
      hideTooltipsExcept(tooltip);
      showPanelTooltip(tooltip, canvas, panel, idx, ev.clientX, ev.clientY, geomKey);
    },
    hoverEnd: () => {
      if (pinnedDay['trip-chart'] != null) {
        // Pinned slice + tooltip stay when mouse leaves all graphs.
        hoverDay = pinnedDay['trip-chart']; drawPanels(); renderTrip();
        if (pinnedPanel !== panel) return;
      } else {
        hoverDay = null; drawPanels(); renderTrip();
      }
      if (pinnedDay['trip-chart'] != null && pinnedPanel === panel) {
        const g = canvas[geomKey], r = canvas.getBoundingClientRect();
        showPanelTooltip(tooltip, canvas, panel, pinnedDay['trip-chart'],
          r.left + daySliderX(pinnedDay['trip-chart'], g.n, g.pad.l, g.iw),
          r.top + 60, geomKey);
      } else tooltip.hidden = true;
    } });
  tooltip.addEventListener('click', unpin);
  canvas.addEventListener('keydown', ev => {
    if (!lastMerged.length || !['ArrowLeft', 'ArrowRight', 'Enter'].includes(ev.key)) return;
    ev.preventDefault();
    const cur = pinnedDay['trip-chart'] ?? hoverDay ?? lastMerged.length - 1;
    if (ev.key === 'Enter') {
      if (pinnedDay['trip-chart'] === cur && pinnedPanel === panel) { unpin(); return; }
      pinnedDay['trip-chart'] = cur; pinnedPanel = panel; fillDayForm(cur);
    } else {
      const nxt = Math.min(lastMerged.length - 1,
        Math.max(0, cur + (ev.key === 'ArrowLeft' ? -1 : 1)));
      hoverDay = nxt;
      if (pinnedDay['trip-chart'] != null) {
        pinnedDay['trip-chart'] = nxt; pinnedPanel = panel; fillDayForm(nxt);
      }
    }
    drawPanels(); renderTrip();
  });
}
attachMergedPanel('#trip-chart', '#trip-tooltip', 'altitude', '_chartGeom');
// Graph-section title arrow hides/shows the whole panel (legend child
// arrow inside); redraw on reopen so canvas sizing recovers.
document.querySelectorAll('.graph-section, #graphs-fold').forEach(d =>
  d.addEventListener('toggle', () => { if (d.open) requestAnimationFrame(() => { drawPanels(); renderTrip(); }); }));
attachMergedPanel('#spo2-chart', '#spo2-tooltip', 'spo2-hrv', '_spo2Geom');
attachMergedPanel('#strain-chart', '#strain-tooltip', 'strain', '_strainGeom');
attachMergedPanel('#feeling-chart', '#feeling-tooltip', 'feeling', '_feelingGeom');
// Trip Viewer: single altitude panel, same snap + pin/unpin, 4-line cap.
function attachNodeQuery(canvas, tooltip) {
  if (!canvas || !tooltip) return;
  const dayAt = ev => { const r = canvas.getBoundingClientRect();
    const g = canvas._chartGeom; if (!g) return null;
    return indexAtSliderX(ev.clientX - r.left, g.n, g.pad.l, g.iw); };
  const showTip = (idx, ev) => {
    const d = (canvas._dayDetails || [])[idx];
    if (!d) { tooltip.hidden = true; return; }
    const r = canvas.getBoundingClientRect();
    tooltip.innerHTML = detailHtml(d); tooltip.hidden = false;
    tooltip.classList.toggle('pinned', pinnedDay[canvas.id] === idx);
    const g = canvas._chartGeom;
    const anchorX = g ? daySliderX(idx, g.n, g.pad.l, g.iw)
      : ev.clientX - r.left;
    placeTooltip(tooltip, canvas, anchorX, ev.clientY);
  };
  // Hover slice must REDRAW like Current Trip (Mark, Dec 17): the old
  // handler only moved the tooltip, so no slice line/node highlight
  // ever followed the cursor in Trip Viewer.
  attachChartPointer(canvas, { dayAt,
    hover: (idx, ev, drag) => {
      // Pinned slice frozen against plain hover; a drag scrubs it.
      if (pinnedDay[canvas.id] != null && !drag) return;
      if (pinnedDay[canvas.id] != null && drag) pinnedDay[canvas.id] = idx;
      if (idx !== viewerHoverDay) { viewerHoverDay = idx; renderViewer(); }
      showTip(idx, ev);
    },
    tapPin: (idx, ev) => {
      if (pinnedDay[canvas.id] === idx) {
        pinnedDay[canvas.id] = null; viewerHoverDay = idx;
        renderViewer(); showTip(idx, ev); return;
      }
      pinnedDay[canvas.id] = idx; viewerHoverDay = idx;
      renderViewer(); showTip(idx, ev);
    },
    hoverEnd: () => {
      if (pinnedDay[canvas.id] != null) return; // pinned slice+tip stay
      viewerHoverDay = null; tooltip.hidden = true; renderViewer();
    } });
  tooltip.addEventListener('click', () => {
    if (pinnedDay[canvas.id] == null) return;
    viewerHoverDay = pinnedDay[canvas.id];
    pinnedDay[canvas.id] = null; tooltip.hidden = true; renderViewer(); });
  canvas.addEventListener('keydown', ev => {
    const details = canvas._dayDetails || [];
    if (!details.length
      || !['ArrowLeft', 'ArrowRight', 'Enter'].includes(ev.key)) return;
    ev.preventDefault();
    const cur = pinnedDay[canvas.id] ?? viewerHoverDay ?? (details.length - 1);
    if (ev.key === 'Enter') {
      pinnedDay[canvas.id] = pinnedDay[canvas.id] === cur ? null : cur;
      viewerHoverDay = cur;
    } else {
      const nxt = Math.min(details.length - 1,
        Math.max(0, cur + (ev.key === 'ArrowLeft' ? -1 : 1)));
      viewerHoverDay = nxt;
      if (pinnedDay[canvas.id] != null) pinnedDay[canvas.id] = nxt;
    }
    renderViewer();
  });
}
attachNodeQuery($('#viewer-chart'), $('#viewer-tooltip'));


function modelRows() {
  const d = entries.filter(e => (e.sleepFt ?? e.altitudeFt) != null)
    .map(e => ({ sleepFt: e.sleepFt ?? e.altitudeFt, maxFt: e.maxFt ?? e.altitudeFt }));
  return simulate(d, params());
}
function tripDays(tripId, kind) {
  return days.filter(d => d.tripId === tripId && d.kind === kind);
}

function tripOptions(selectedId, { list = trips, empty = 'No trips yet', kind = false } = {}) {
  // No "(completed)" in titles — the date is sufficient (Mark, Dec 17).
  // Simulations carry no label at all; only planned/current are tagged,
  // to tell a planned original from its current copy where both show.
  return list.map(t => { const k = normalizeTripKind(t.kind);
    return `<option value="${esc(t.id)}">${esc(tripDisplayName(t))}${kind && (k === 'planned' || k === 'current') ? ` (${k})` : ''}</option>`; }).join('')
    || `<option value="">${esc(empty)}</option>`;
}
function mergedForTrip(trip) {
  const planned = days.filter(d => d.tripId === trip.id && d.kind !== 'actual');
  const actual = tripDays(trip.id, 'actual');
  const merged = mergePlannedActual(planned, actual);
  const models = warpedTripModel(merged, localDateStr(), params());
  return { planned, actual, merged, ...models };
}
function dayTableHtml(merged) {
  return '<table><thead><tr><th>Day</th><th>Planned sleep/max</th>'
    + '<th>Actual sleep/max</th><th>Recorded</th></tr></thead><tbody>'
    + merged.map(r => {
      const linked = entriesForDate(entries, r.date);
      const feels = checkinsForDate(checkins, r.date);
      // Label provenance stays internal — no provenance tag (Mark, Dec 17).
      const camp = r.campLabel || r.label ? esc(r.campLabel || r.label) : '';
      const high = r.highpointLabel ? esc(r.highpointLabel) : '';
      return `<tr><td><strong>${esc(r.date || ('day ' + ((r.dayIndex ?? r.index) + 1)))}</strong>`
        + `${camp ? '<br>● ' + camp : ''}${high ? '<br>▲ ' + high : ''}</td>`
        + `<td>${formatAltitudePairFt(r.plannedSleepFt, r.plannedMaxFt, units)}</td>`
        + `<td>${r.hasActual ? `<strong>${formatAltitudePairFt(r.actualSleepFt, r.actualMaxFt, units)}</strong> (${esc(r.source)})` : '–'}`
        + `${r.actual?.notes ? '<br><span class="mut">' + esc(r.actual.notes) + '</span>' : ''}</td>`
        + `<td>${linked.map(e => `SpO2 ${e.spo2 ?? '–'}%${piQuality(e.pi) === 'suspect' ? ' (PI suspect)' : ''}`).join(', ')}`
        + `${feels.length ? (linked.length ? '<br>' : '') + feels.map(c => `feel ${c.context} ${c.composite?.toFixed(1) ?? '–'}`).join(' · ') : ''}</td></tr>`;
    }).join('') + '</tbody></table>';
}
function renderTrip() {
  const currents = currentTrips(trips);
  if (!currents.some(t => t.id === currentTripId)) currentTripId = currents[0]?.id || null;
  for (const id of ['#model-trip-select']) {
    $(id).innerHTML = tripOptions(currentTripId,
      { list: currents, empty: 'No current trip — start a planned trip in Trip Viewer' });
    $(id).value = currentTripId || ''; }
  $('#current-trip-complete').hidden = !currentTripId;
  const trip = trips.find(t => t.id === currentTripId);
  if ($('#current-trip-edit-row').hidden) $('#current-trip-title').value = trip?.name || '';
  if (!trip) {
    lastMerged = []; drawPanels();
    renderViewer(); renderBuilder(); return;
  }
  const { merged, plannedModel, warpedModel: mergedModel } = mergedForTrip(trip);
  // Display starts at trip start; pre-trip baseline remains in computation.
  const win = displayWindow(merged, { prior: !trip.startDate });
  fullMerged = win.merged;
  if (!dateRange || dateRange.end >= fullMerged.length)
    dateRange = clampDateRange(dateRange, fullMerged.length);
  updateRangeUI();
  const ranged = fullMerged.slice(dateRange.start, dateRange.end + 1);
  drawTripChart($('#trip-chart'), ranged, plannedModel, mergedModel, entries, checkins,
    { layers, units, today: localDateStr(), displayStartIndex: win.startIndex + dateRange.start, selectedIndex: pinnedDay['trip-chart'] ?? hoverDay, selectedPinned: selectedPinned(), showDateAxis: true, showTodayLabel: !(layers.spo2Morning || layers.spo2Midday || layers.spo2Evening || layers.watch || layers.symptoms) });
  lastMerged = ranged; drawPanels();
  
  renderViewer(); renderBuilder();
}
// --- Trip Viewer: browse any trip, editable title, same display window ---
function renderViewer() {
  // Viewer: fully planned (undated) + fully completed (dated) only —
  // the Current Trip copy never repeats here (Mark, Dec 17).
  const viewable = viewerTrips(trips, currentTripId);
  if (!viewable.some(t => t.id === viewerTripId)) viewerTripId = viewable[0]?.id || null;
  $('#viewer-trip-select').innerHTML = tripOptions(viewerTripId,
    { list: viewable, kind: true, empty: 'No trips yet' });
  $('#viewer-trip-select').value = viewerTripId || '';
  const trip = viewable.find(t => t.id === viewerTripId);
  const existing = currentTrips(trips).find(t => t.basedOnTripId === viewerTripId);
  $('#viewer-make-current').textContent = existing
    ? 'Open Current Trip copy' : 'Start as Current Trip (copy)';
  $('#viewer-make-current').hidden = !trip || normalizeTripKind(trip.kind) === 'simulation';
  if ($('#viewer-trip-edit-row').hidden) $('#viewer-trip-title').value = trip?.name || '';
  if (!trip) { viewerFullMerged = []; viewerRangeCtl.updateUI(); return; }
  const { merged, plannedModel, warpedModel } = mergedForTrip(trip);
  const win = displayWindow(merged, { prior: !trip.startDate, trimTail: true });
  viewerFullMerged = win.merged;
  if (viewerRangeTripId !== trip.id) {
    viewerRangeTripId = trip.id;
    viewerDateRange = { start: 0, end: viewerFullMerged.length - 1 };
    pinnedDay['viewer-chart'] = null; viewerHoverDay = null; }
  viewerDateRange = clampDateRange(viewerDateRange, viewerFullMerged.length);
  viewerRangeCtl.updateUI();
  const ranged = viewerFullMerged.slice(viewerDateRange.start,
    viewerDateRange.end + 1);
  if (activeTab === 'viewer')
    drawTripChart($('#viewer-chart'), ranged, plannedModel, warpedModel, entries, checkins,
      { layers, units, today: localDateStr(), displayStartIndex: win.startIndex + viewerDateRange.start, solidLines: true, selectedIndex: pinnedDay['viewer-chart'] ?? viewerHoverDay, selectedPinned: pinnedDay['viewer-chart'] != null });
  
}
// --- Trip Builder: new trips + edit sleep/max on existing days ---
let builderRows = [{ date: '', campLabel: '', highpointLabel: '', sleepFt: '', maxFt: '' }];
function builderRowHtml(r, i, prefix) {
  const alt = v => v === '' || v == null ? '' : ftToAltitudeInput(v, units);
  return `<div class="builder-row" data-${prefix}-row="${i}">
    <input type="date" data-f="date" value="${esc(r.date || '')}" aria-label="Date">
    <input data-f="campLabel" value="${esc(r.campLabel || r.label || '')}" placeholder="Camp / sleep" aria-label="Camp label">
    <input data-f="highpointLabel" value="${esc(r.highpointLabel || '')}" placeholder="High point" aria-label="High-point label">
    <input type="number" data-f="sleepFt" data-altitude-input value="${alt(r.sleepFt)}" placeholder="Sleep" aria-label="Sleep altitude">
    <input type="number" data-f="maxFt" data-altitude-input value="${alt(r.maxFt)}" placeholder="Max" aria-label="Day max altitude">
    <button type="button" class="secondary" data-${prefix}-del="${i}" aria-label="Remove day">✕</button></div>`;
}
function readBuilderRows(prefix) {
  return [...document.querySelectorAll(`[data-${prefix}-row]`)].map(el => {
    const get = f => el.querySelector(`[data-f="${f}"]`).value;
    return { id: el.dataset.dayId || null, date: get('date') || null,
      campLabel: get('campLabel'), highpointLabel: get('highpointLabel'),
      sleepFt: altitudeInputToFt(get('sleepFt'), units),
      maxFt: altitudeInputToFt(get('maxFt'), units) };
  });
}
function renderBuilder() {
  $('#builder-rows').innerHTML = builderRows.map((r, i) => builderRowHtml(r, i, 'builder')).join('');
  document.querySelectorAll('[data-builder-del]').forEach(b => b.onclick = () => {
    builderRows = readBuilderRows('builder'); builderRows.splice(+b.dataset.builderDel, 1);
    if (!builderRows.length) builderRows = [{ date: '', campLabel: '', highpointLabel: '', sleepFt: '', maxFt: '' }];
    renderBuilder(); });
  const sel = $('#builder-trip-select');
  const prev = sel.value || viewerTripId || currentTripId;
  const selectable = selectorTrips(trips);
  sel.innerHTML = tripOptions(prev, { list: selectable, kind: true }); sel.value = selectable.some(t => t.id === prev) ? prev : (selectable[0]?.id || '');
  const kind = $('#builder-kind').value;
  const editDays = days.filter(d => d.tripId === sel.value && d.kind === kind)
    .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
  $('#builder-edit-rows').innerHTML = editDays.map((d, i) =>
    builderRowHtml(d, i, 'edit').replace('class="builder-row"',
      `class="builder-row" data-day-id="${esc(d.id)}"`)).join('')
    || '<p class="mut">No days of this kind yet — add one.</p>';
  document.querySelectorAll('[data-edit-del]').forEach(b => b.onclick = async () => {
    const row = b.closest('[data-edit-row]');
    if (row?.dataset.dayId) await store.days.remove(row.dataset.dayId);
    await refresh(); });
}

// --- Core load/render (restored Dec 17: these were called everywhere
// but defined nowhere, so init died at refresh() before loading data) ---
function renderEntries() {
  const el = $('#entries'); if (!el) return;
  const recent = [...entries].sort((a, b) =>
    String(b.timestamp || b.datetimeLabel || '').localeCompare(
      String(a.timestamp || a.datetimeLabel || ''))).slice(0, 30);
  el.innerHTML = recent.map(e => `<li><strong>${esc(String(e.timestamp || e.datetimeLabel || '').slice(0, 16).replace('T', ' '))}</strong>`
    + `${e.spo2 != null ? ` SpO2 ${esc(e.spo2)}%` : ''}${e.pi != null ? ` · PI ${esc(e.pi)}%` : ''}`
    + `${e.hr != null ? ` · HR ${esc(e.hr)}` : ''}`
    + `${(e.altitudeFt ?? e.sleepFt) != null ? ` · ${fmtAlt(e.altitudeFt ?? e.sleepFt)}` : ''}`
    + `${e.location ? ' · ' + esc(e.location) : ''}`
    + `${e.notes ? '<br><span class="mut">' + esc(e.notes) + '</span>' : ''}</li>`).join('')
    || '<li class="mut">None yet.</li>';
  const act = $('#activities');
  if (act) act.innerHTML = activities.map(a =>
    `<li>${esc(a.date || '')} ${esc(a.name || a.format || 'activity')}`
    + `${a.maxFt != null ? ' · max ' + fmtAlt(a.maxFt) : ''}</li>`).join('')
    || '<li class="mut">None imported yet.</li>';
}
function render() {
  renderTrip(); renderCheckins(); renderEntries();
}
async function refresh() {
  [entries, trips, days, activities, checkins] = await Promise.all([
    store.entries.all(), store.trips.all(), store.days.all(),
    store.activities.all(), store.checkins.all()]);
  entries = entries.map(normalizeEntry);
  trips = trips.map(normalizeTrip);
  days = days.map(normalizeDay);
  checkins = checkins.map(normalizeCheckin);
  render();
}
async function applyTripMigration() {
  const m = migrateTrips(trips, days, currentTripId);
  for (const t of m.trips) await store.trips.put(t);
  for (const d of m.days) await store.days.put(d);
  if (m.trips.length || m.days.length) await refresh();
}
/** First install: seed trips/days from trips-seed.json. Existing DBs:
 *  backfill camp/high-point labels (and their provenance) onto seed
 *  days that have none yet — a manually edited label always wins. */
async function loadTripSeed() {
  const seed = await (await fetch('trips-seed.json', { cache: 'no-store' })).json();
  const seedDays = [];
  let changed = 0;
  for (const t of seed.trips || []) {
    // Restore a missing trip record (e.g. the Current South America copy)
    // without overwriting any existing trip/day data. Count it as a
    // change even when its days already exist as orphans, or the
    // in-memory selector would stay on "No current trip" until reload.
    if (!trips.some(x => x.id === t.id)) {
      await store.trips.put(normalizeTrip(t)); changed++; }
    for (const d of [...(t.plannedDays || []), ...(t.actualDays || [])])
      seedDays.push(normalizeDay(d));
  }
  for (const sd of seedDays) {
    const cur = days.find(d => d.id === sd.id);
    if (!cur) { await store.days.put(sd); changed++; continue; }
    const patch = {};
    if (!cur.campLabel && sd.campLabel) {
      patch.campLabel = sd.campLabel; patch.label = sd.campLabel;
      patch.campLabelSource = sd.campLabelSource; }
    if (!cur.highpointLabel && sd.highpointLabel) {
      patch.highpointLabel = sd.highpointLabel;
      patch.highpointLabelSource = sd.highpointLabelSource; }
    if (Object.keys(patch).length) {
      await store.days.put(normalizeDay({ ...cur, ...patch })); changed++; }
  }
  if (changed || !trips.length) await refresh();
}
function wireTitleEdit(which, getId) {
  const editBtn = $(`#${which}-trip-edit`), row = $(`#${which}-trip-edit-row`);
  const input = $(`#${which}-trip-title`);
  if (!editBtn || !row || !input) return;
  editBtn.onclick = () => { row.hidden = false; input.focus(); input.select(); };
  $(`#${which}-trip-edit-cancel`).onclick = () => { row.hidden = true; render(); };
  $(`#${which}-trip-rename`).onclick = async () => {
    const trip = trips.find(t => t.id === getId()); if (!trip) return;
    try {
      await store.trips.put(renameTrip(trip, { name: input.value }, trips));
      row.hidden = true; await refresh();
    } catch (err) { alert(err.message); }
  };
}

// --- Tabs ---
// One Feeling form, two homes (Mark, Dec 17): bottom of Current Trip as
// "Edit Feeling Check-in" tied to the pinned slice date (date locked),
// and on Log for arbitrary-date entry (date editable). Relocating the
// single node keeps one set of ids/handlers/drafts.
function placeCheckinCard(tab) {
  const card = $('#checkin-card'); if (!card) return;
  const summary = card.querySelector('#checkin-fold > summary');
  const date = $('#checkin-date');
  if (tab === 'current') {
    $('#edit-day-card')?.after(card);
    card.dataset.tabPanel = 'current';
    if (summary) summary.textContent = 'Edit Feeling Check-in';
    if (date) date.disabled = true; // pinned slice sets the date
  } else if (tab === 'log') {
    $('#recent-checkins-card')?.before(card);
    card.dataset.tabPanel = 'log';
    if (summary) summary.textContent = 'Feeling check-in';
    if (date) date.disabled = false; // arbitrary date
  }
}
function setTab(tab) {
  activeTab = ['current', 'viewer', 'builder', 'log', 'settings'].includes(tab) ? tab : 'current';
  localStorage.setItem('altitude-tab', activeTab);
  placeCheckinCard(activeTab);
  document.querySelectorAll('#app-tabs [data-tab]').forEach(b =>
    b.setAttribute('aria-selected', String(b.dataset.tab === activeTab)));
  document.querySelectorAll('[data-tab-panel]').forEach(p =>
    p.hidden = p.dataset.tabPanel !== activeTab);
  render(); // canvases need visible size
}
document.querySelectorAll('#app-tabs [data-tab]').forEach(b =>
  b.onclick = () => setTab(b.dataset.tab));
setTab(activeTab); // visibility/order now; async init only fills data

// --- Feeling check-ins ---
function ciAltitudeAutofill() {
  if (ciAltitudeTouched) return;
  const date = $('#checkin-date').value;
  const a = altitudeForDate(days, date, currentTripId);
  $('#checkin-altitude').value = ftToAltitudeInput(a.altitudeFt, units);
  $('#checkin-altitude-source').textContent = a.altitudeFt != null
    ? ''
    : 'No planned/actual day for this date — altitude optional, type it if known.';
}

const CI_WATCH_INPUTS = { overnightHrvMs: '#checkin-hrv',
  overnightRestingHrBpm: '#checkin-rhr', garminRecoveryHours: '#checkin-garmin-recovery',
  garminTrainingStatus: '#checkin-garmin-status', garminTrainingLoad: '#checkin-garmin-load',
  garminBodyBattery: '#checkin-garmin-battery', garminStress: '#checkin-garmin-stress',
  garminRest: '#checkin-garmin-rest', garminAltitudeAcclimationFt: '#checkin-garmin-acclimation' };
function ciSnapshot() {
  return { answers: { ...ciAnswers }, editingId: ciEditingId, loaded: ciLoaded,
    altitudeTouched: ciAltitudeTouched, altitude: $('#checkin-altitude').value,
    note: $('#checkin-note').value,
    watch: Object.fromEntries(Object.entries(CI_WATCH_INPUTS).map(([f, id]) => [f, $(id).value])) };
}
function ciApplySnapshot(snap) {
  ciAnswers = { ...snap.answers }; ciEditingId = snap.editingId; ciLoaded = snap.loaded;
  ciAltitudeTouched = snap.altitudeTouched;
  $('#checkin-altitude').value = snap.altitude; $('#checkin-note').value = snap.note;
  for (const [f, id] of Object.entries(CI_WATCH_INPUTS)) $(id).value = snap.watch[f] ?? '';
}
/** Load the saved check-in for date+context into the form (selections hold
 *  on revisit), else an unsaved draft, else blank with synced fields
 *  pre-filled when a synced-only row exists. */
function loadCheckinForm(date, context) {
  ciContext = context;
  const draft = ciDrafts.get(`${date}|${context}`);
  if (draft) { ciApplySnapshot(draft); renderCheckinForm(); return; }
  const c = findCheckinFor(checkins, date, context);
  ciAnswers = c ? { ...c.answers } : {};
  ciEditingId = c?.id || null; ciLoaded = c || null;
  ciAltitudeTouched = !!c;
  if (c) $('#checkin-altitude').value = ftToAltitudeInput(c.altitudeFt, units);
  $('#checkin-note').value = c?.note || '';
  for (const [f, id] of Object.entries(CI_WATCH_INPUTS)) $(id).value = c?.[f] ?? '';
  renderCheckinForm();
}
function switchCheckin(date, context) {
  const curDate = $('#checkin-date').value || localDateStr();
  if (curDate !== date || ciContext !== context)
    ciDrafts.set(`${curDate}|${ciContext}`, ciSnapshot());
  $('#checkin-date').value = date;
  loadCheckinForm(date, context);
}
function renderCheckinForm() {
  const fill = checkinFillState(checkins, $('#checkin-date').value || localDateStr());
  document.querySelectorAll('#checkin-context button').forEach(b => {
    const f = fill[b.dataset.context];
    const name = b.dataset.context[0].toUpperCase() + b.dataset.context.slice(1);
    b.setAttribute('aria-pressed', String(b.dataset.context === ciContext));
    b.classList.toggle('filled', !!f?.filled);
    b.textContent = f?.filled ? `${name} ✓ ${f.answered}/${f.total}` : name;
    b.setAttribute('aria-label', f?.filled
      ? `${name} check-in, filled ${f.answered} of ${f.total}` : `${name} check-in, not filled`);
  });
  $('#checkin-items').innerHTML = itemsForContext(ciContext).map(item => `
    <div class="checkin-row"><span class="row-label">${esc(item.label)}</span>
    <div class="scale-btns">${[1, 2, 3, 4, 5].map(v =>
      `<div class="scale-choice${ciAnswers[item.key] === v ? ' selected' : ''}"><button type="button" data-item="${item.key}" data-value="${v}"
        aria-pressed="${ciAnswers[item.key] === v}"
        aria-label="${esc(item.label)} ${v}: ${esc(item.scale[v - 1])}">${v}</button><span class="scale-desc">${esc(item.scale[v - 1])}</span></div>`).join('')}
    </div></div>`).join('');
  document.querySelectorAll('#checkin-items button').forEach(b => b.onclick = () => {
    ciAnswers[b.dataset.item] = Number(b.dataset.value); renderCheckinForm(); });
  const s = scoreCheckin(ciAnswers, ciContext);
  $('#checkin-progress').textContent =
    `${s.answered}/${s.total} answered${s.composite != null ? ` · composite ${s.composite.toFixed(1)} / 5` : ''}`;
  $('#checkin-save').disabled = s.answered === 0;
  ciAltitudeAutofill();
}
function renderDueBanner() {
  const rows = dueCheckins({ checkins, promptTimes });
  const pending = rows.filter(r => r.status === 'due' || r.status === 'missed');
  const banner = $('#due-banner');
  banner.hidden = !pending.length;
  banner.innerHTML = pending.map(r =>
    `${r.status === 'missed' ? 'Missed' : 'Due'}: ${r.context} check-in (${r.promptTime})
     <button type="button" data-due="${r.context}">Do it now</button>`).join(' ');
  banner.querySelectorAll('[data-due]').forEach(b => b.onclick = () => {
    switchCheckin(localDateStr(), b.dataset.due);
    // Banner shows on every tab but the form lives on Log — switch and
    // unfold first, else scrollIntoView targets a hidden panel and
    // nothing visibly happens.
    setTab('log');
    const fold = $('#checkin-fold'); if (fold) fold.open = true;
    $('#checkin-card').scrollIntoView({ behavior: 'smooth' });
    document.querySelector('#checkin-items button')?.focus({ preventScroll: true }); });
  // Optional Notification API: fires while the app is open.
  if ('Notification' in window && Notification.permission === 'granted')
    for (const r of pending) {
      const key = `${r.date}-${r.context}`;
      if (!notifiedDue.has(key)) { notifiedDue.add(key);
        try { new Notification(`Feeling check-in ${r.status}`,
          { body: `${r.context} check-in (${r.promptTime}) — tap 1–5, under 30s.` }); } catch { /* unsupported */ } }
    }
}
function renderCheckins() {
  renderDueBanner();
  const recent = [...checkins].sort((a, b) =>
    String(b.date + b.timestamp).localeCompare(String(a.date + a.timestamp))).slice(0, 14);
  $('#checkins').innerHTML = recent.map(c => `<li><strong>${esc(c.date)} ${esc(c.context)}</strong>
    composite ${c.composite?.toFixed(1) ?? '–'}/5 (${c.answered}/${c.total})
    ${c.altitudeFt != null ? `· ${fmtAlt(c.altitudeFt)}` : ''}
    ${Object.entries(c.answers).filter(([, v]) => v >= 4)
      .map(([k, v]) => `· ${esc(CHECKIN_ITEMS.find(i => i.key === k)?.label || k)} ${v}`).join('')}
    ${c.note ? '<br><span class="mut">' + esc(c.note) + '</span>' : ''}
    <button class="secondary" data-ci-edit="${esc(c.id)}">Edit</button>
    <button class="secondary" data-ci-del="${esc(c.id)}">Delete</button></li>`).join('')
    || '<li class="mut">None yet.</li>';
  document.querySelectorAll('[data-ci-del]').forEach(b => b.onclick = async () => {
    await store.checkins.remove(b.dataset.ciDel); await refresh(); });
  document.querySelectorAll('[data-ci-edit]').forEach(b => b.onclick = () => {
    const c = checkins.find(x => x.id === b.dataset.ciEdit); if (!c) return;
    ciDrafts.delete(`${c.date}|${c.context}`);
    switchCheckin(c.date, c.context);
    $('#checkin-status').textContent = `Editing ${c.date} ${c.context} — save overwrites it.`;
    // Recent check-ins and the form both live on Log.
    setTab('log');
    const fold = $('#checkin-fold'); if (fold) fold.open = true;
    $('#checkin-card').scrollIntoView({ behavior: 'smooth' }); });
}
wireTitleEdit('current', () => currentTripId);
wireTitleEdit('viewer', () => viewerTripId);
$('#model-trip-select').addEventListener('change', e => {
  currentTripId = e.target.value || null;
  pinnedDay['trip-chart'] = null; hoverDay = null; dateRange = null;
  persistGraphPrefs(); renderTrip(); });
$('#viewer-trip-select').addEventListener('change', e => {
  viewerTripId = e.target.value || null;
  localStorage.setItem('altitude-viewer-trip-id', viewerTripId || '');
  pinnedDay['viewer-chart'] = null; viewerHoverDay = null; renderViewer(); });
$('#viewer-make-current').onclick = async () => {
  const existing = currentTrips(trips).find(t => t.basedOnTripId === viewerTripId);
  if (existing) { currentTripId = existing.id; }
  else {
    const source = trips.find(t => t.id === viewerTripId); if (!source) return;
    const { trip, days: copied } = startCurrentTrip(source,
      days.filter(d => d.tripId === source.id));
    await store.trips.put(trip);
    for (const d of copied) await store.days.put(d);
    currentTripId = trip.id; await refresh();
  }
  localStorage.removeItem('altitude-trip-none'); persistGraphPrefs(); setTab('current'); };
$('#current-trip-complete').onclick = async () => {
  const trip = trips.find(t => t.id === currentTripId); if (!trip) return;
  const { trip: done, removedDays } = completeTrip(trip,
    days.filter(d => d.tripId === trip.id), localDateStr());
  await store.trips.put(done);
  for (const d of removedDays) await store.days.remove(d.id);
  viewerTripId = done.id; currentTripId = null;
  localStorage.setItem('altitude-viewer-trip-id', done.id);
  persistGraphPrefs(); await refresh(); setTab('viewer'); };
$('#builder-add-day').onclick = () => { builderRows = readBuilderRows('builder');
  const last = builderRows.at(-1);
  let date = '';
  if (last?.date) { const d = new Date(last.date + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + 1); date = d.toISOString().slice(0, 10); }
  builderRows.push({ date, campLabel: '', highpointLabel: '', sleepFt: last?.sleepFt ?? '', maxFt: '' });
  renderBuilder(); };
$('#builder-create').onclick = async () => {
  try {
    const { trip, days: newDays } = buildTrip({ name: $('#builder-name').value,
      existingTrips: trips,
      startDate: $('#builder-start').value || null,
      rows: readBuilderRows('builder') });
    await store.trips.put(trip);
    for (const d of newDays) await store.days.put(d);
    viewerTripId = trip.id;
    localStorage.setItem('altitude-viewer-trip-id', trip.id);
    $('#builder-status').textContent = `Created planned trip ${tripDisplayName(trip)} (${newDays.length} days) — start it from Trip Viewer when ready.`;
    builderRows = [{ date: '', campLabel: '', highpointLabel: '', sleepFt: '', maxFt: '' }];
    await refresh(); setTab('viewer');
  } catch (err) { $('#builder-status').textContent = err.message; alert(err.message); } };
$('#builder-trip-select').addEventListener('change', renderBuilder);
$('#builder-kind').addEventListener('change', renderBuilder);
$('#builder-edit-add').onclick = async () => {
  const tripId = $('#builder-trip-select').value; if (!tripId) return;
  const kind = $('#builder-kind').value;
  const existing = days.filter(d => d.tripId === tripId && d.kind === kind);
  const lastDate = existing.map(d => d.date).filter(Boolean).sort().at(-1);
  let date = localDateStr();
  if (lastDate) { const d = new Date(lastDate + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + 1); date = d.toISOString().slice(0, 10); }
  await store.days.put(normalizeDay({ id: newId(), tripId, kind, date,
    sleepFt: existing.at(-1)?.sleepFt ?? null, source: 'trip-builder' }));
  await refresh(); };
$('#builder-edit-save').onclick = async () => {
  const tripId = $('#builder-trip-select').value, kind = $('#builder-kind').value;
  for (const row of readBuilderRows('edit')) {
    const existing = days.find(d => d.id === row.id)
      || days.find(d => d.tripId === tripId && d.kind === kind && d.date === row.date);
    const base = existing || normalizeDay({ id: newId(), tripId, kind });
    await store.days.put(editDayAltitudes(base, row));
  }
  $('#builder-status').textContent = 'Day edits saved.';
  await refresh(); };
document.querySelectorAll('[data-layer]').forEach(el =>
  el.addEventListener('change', () => {
    layers = normalizeLayers({ ...layers, [el.dataset.layer]: el.checked });
    syncLayerInputs(); persistGraphPrefs(); renderTrip();
    if (!trips.length) render();
  }));
syncLayerInputs();
// Check-in form events
document.querySelectorAll('#checkin-context button').forEach(b => b.onclick = () =>
  switchCheckin($('#checkin-date').value || localDateStr(), b.dataset.context));
$('#checkin-date').addEventListener('change', e =>
  switchCheckin(e.target.value || localDateStr(), ciContext));
$('#checkin-altitude').addEventListener('input', () => { ciAltitudeTouched = true; });
$('#checkin-save').onclick = async () => {
  const date = $('#checkin-date').value || localDateStr();
  const existing = (ciEditingId && checkins.find(c => c.id === ciEditingId))
    || findCheckinFor(checkins, date, ciContext);
  const watch = Object.fromEntries(Object.entries(CI_WATCH_INPUTS)
    .map(([f, id]) => [f, $(id).value]));
  // Provenance: a watch value the user typed/changed is manual and governs
  // over later syncs; an untouched synced value keeps its source.
  const fieldSources = { ...(existing?.fieldSources || {}) };
  let watchManual = !!existing?.watchManual;
  for (const [f, v] of Object.entries(watch)) {
    if (v === '' || v == null) { delete fieldSources[f]; continue; }
    if (!existing || String(existing[f] ?? '') !== String(v)) {
      fieldSources[f] = 'manual'; watchManual = true;
    }
  }
  const rec = normalizeCheckin({ ...(existing || {}),
    id: existing?.id || newId(), date, context: ciContext,
    timestamp: existing?.timestamp || new Date().toISOString(), answers: ciAnswers,
    altitudeFt: altitudeInputToFt($('#checkin-altitude').value, units),
    altitudeSource: ciAltitudeTouched ? 'manual'
      : altitudeForDate(days, date, currentTripId).altitudeSource,
    tripId: currentTripId, note: $('#checkin-note').value.trim(), ...watch,
    garminSource: watchManual ? 'manual' : (existing?.garminSource || ''),
    watchManual, fieldSources,
    createdAt: existing?.createdAt, updatedAt: new Date().toISOString() });
  await store.checkins.put(rec);
  ciDrafts.delete(`${date}|${ciContext}`);
  $('#checkin-status').textContent =
    `Saved ${rec.date} ${rec.context}: composite ${rec.composite?.toFixed(1)}/5 (${rec.answered}/${rec.total}).`;
  await refresh();
  loadCheckinForm(date, ciContext); // stay: selections + ✓ show it held
};
for (const c of CONTEXTS) $(`#prompt-${c}`).addEventListener('change', async e => {
  promptTimes = normalizePromptTimes({ ...promptTimes, [c]: e.target.value });
  e.target.value = promptTimes[c];
  await store.settings.put({ id: 'prompt-times', promptTimes });
  renderDueBanner();
});
// Notifications fire while the app is open; the in-app banner is the prompt.
// No explanatory copy when it works — the button shows its state, and only a
// blocked/unsupported state explains itself (hover title + tap message).
function syncNotifyButton() {
  const btn = $('#notify-permission');
  const state = !('Notification' in window) ? 'unsupported' : Notification.permission;
  btn.dataset.notifyState = state;
  btn.classList.toggle('is-disabled', state !== 'default');
  btn.setAttribute('aria-disabled', state !== 'default' ? 'true' : 'false');
  if (state === 'granted') {
    btn.textContent = 'Notifications on';
    btn.title = 'Check-in notifications are on while the app is open.';
  } else if (state === 'denied') {
    btn.textContent = 'Notifications blocked';
    btn.title = 'Blocked in browser settings — allow notifications for this site to enable them. The in-app banner still prompts you.';
  } else if (state === 'unsupported') {
    btn.textContent = 'Notifications unavailable';
    btn.title = 'This browser does not support notifications. The in-app banner still prompts you.';
  } else {
    btn.textContent = 'Enable notifications';
    btn.removeAttribute('title');
  }
}
$('#notify-permission').onclick = async () => {
  const state = $('#notify-permission').dataset.notifyState;
  if (state === 'granted') return;
  if (state === 'denied' || state === 'unsupported') {
    $('#notify-status').textContent = $('#notify-permission').title;
    return; }
  const p = await Notification.requestPermission();
  syncNotifyButton();
  $('#notify-status').textContent = p === 'denied' ? $('#notify-permission').title : '';
  renderDueBanner();
};
syncNotifyButton();
setInterval(renderDueBanner, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) renderDueBanner(); });
$('#day-form').addEventListener('submit', async ev => {
  ev.preventDefault();
  if (!currentTripId) { alert('Load/select a trip first'); return; }
  const f = Object.fromEntries(new FormData(ev.target));
  const kind = f.kind === 'planned' ? 'planned' : 'actual';
  const existing = days.find(d => d.tripId === currentTripId && d.kind === kind && d.date === f.date);
  const base = existing || normalizeDay({ id: newId(), tripId: currentTripId, kind, date: f.date });
  await store.days.put(editDayAltitudes(
    { ...base, hours: Number(f.hours) || 8, notes: f.notes || base.notes },
    { campLabel: f.campLabel ?? '', highpointLabel: f.highpointLabel ?? '',
      sleepFt: altitudeInputToFt(f.sleepAlt, units),
      maxFt: altitudeInputToFt(f.maxAlt, units),
      source: f.source || 'manual-edit' }));
  // Graph fields: only groups changed since pin-fill (or typed fresh)
  // apply, as manual overrides of synced/seeded values.
  const graph = applyDayEditGraph({ date: f.date, values: f,
    snapshot: dayFormSnapshot, entries, checkins, tripId: currentTripId });
  for (const e of graph.entriesToPut) await store.entries.put(e);
  for (const id of graph.entriesToRemove) await store.entries.remove(id);
  for (const c of graph.checkinsToPut) await store.checkins.put(c);
  dayFormSnapshot = Object.fromEntries(GRAPH_FIELDS.map(k => [k, f[k] ?? '']));
  await refresh();
});
$('#activity-import').addEventListener('change', async ev => {
  const file = ev.target.files[0]; if (!file) return;
  try {
    const activity = await parseActivityFile(file);
    await store.activities.put(activity);
    let msg = `Imported ${activity.format}: ${activity.date}, max ` +
      `${activity.maxFt != null ? fmtAlt(activity.maxFt) : 'unknown'}, ` +
      `${activity.durationMin != null ? Math.round(activity.durationMin) + ' min' : ''}.`;
    if (currentTripId && activity.date) {
      const existing = days.find(d => d.tripId === currentTripId && d.kind === 'actual' && d.date === activity.date);
      const planned = days.find(d => d.tripId === currentTripId && d.kind !== 'actual' && d.date === activity.date);
      const base = existing || { id: newId(), tripId: currentTripId, date: activity.date,
        campLabel: planned?.campLabel || planned?.label || '',
        campLabelSource: planned?.campLabelSource || '',
        highpointLabel: planned?.highpointLabel || '',
        highpointLabelSource: planned?.highpointLabelSource || '',
        sleepFt: planned?.sleepFt ?? null };
      await store.days.put(applyActivityToDay(base, activity));
      msg += ` Applied to actual day ${activity.date} (max only; sleep left as ${base.sleepFt != null ? fmtAlt(base.sleepFt) : 'blank — log it'}).`;
    }
    $('#activity-status').textContent = msg;
  } catch (err) { $('#activity-status').textContent = `Import failed: ${err.message}`; }
  ev.target.value = ''; await refresh();
});
// Phone altimeter
const baro = detectBarometer();
$('#altimeter-status').textContent = baro.available
  ? 'Barometer interface present in this browser.'
  : 'Barometer: not exposed by this browser (expected in Chrome on the S24). GPS + manual available.';
function fillAltitude(m, note) {
  const form = $('#entry-form');
  form.elements.altitude.value = ftToAltitudeInput(m / 0.3048, units);
  $('#altimeter-status').textContent = note;
}
$('#gps-alt').onclick = async () => {
  try {
    const r = await readGpsAltitude();
    if (r.altitudeM == null) { $('#altimeter-status').textContent =
      `GPS fix but no altitude (horizontal ±${formatAltitudeM(r.horizontalAccuracyM, units)}). Enter manually.`; return; }
    fillAltitude(r.altitudeM, `GPS altitude ${formatAltitudeM(r.altitudeM, units)} ` +
      `(±${r.altitudeAccuracyM != null ? formatAltitudeM(r.altitudeAccuracyM, units) + ' vertical' : 'accuracy unknown'}, ` +
      `WGS84 ellipsoid — approximate). Filled into log form; check before saving.`);
  } catch (err) { $('#altimeter-status').textContent = `${err.message}. Enter altitude manually.`; }
};
$('#baro-alt').onclick = async () => {
  try {
    const { pressureHpa } = await readBarometerOnce();
    const qnh = Number($('#qnh').value) || 1013.25;
    const m = pressureToAltitudeM(pressureHpa, qnh);
    fillAltitude(m, `Barometer ${pressureHpa.toFixed(1)} hPa, QNH ${qnh} → ${formatAltitudeM(m, units)}. ` +
      'Weather moves QNH — calibrate against a known altitude that day.');
  } catch (err) { $('#altimeter-status').textContent = `${err.message} Use GPS or manual.`; }
};
$('#entry-form').addEventListener('submit', async ev => {
  ev.preventDefault(); const f = Object.fromEntries(new FormData(ev.target));
  const now = new Date().toISOString();
  await store.entries.put(normalizeEntry({ ...f, id: newId(), createdAt: now, updatedAt: now,
    altitudeFt: altitudeInputToFt(f.altitude, units), altitudeM: null,
    sleepFt: altitudeInputToFt(f.sleepAlt, units),
    maxFt: altitudeInputToFt(f.maxAlt, units) }));
  ev.target.reset(); setNow(); await refresh();
});
function setNow() { const el = document.querySelector('[name=timestamp]');
  el.value = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  const d = document.querySelector('#day-form [name=date]');
  if (d && !d.value) d.value = localDateStr(); } // local, not UTC
setNow();
// File dialogs open from their button only — not surrounding text/space.
document.querySelectorAll('[data-file-for]').forEach(b =>
  b.onclick = () => document.getElementById(b.dataset.fileFor)?.click());
const download = (name, text, type) => { const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click();
  URL.revokeObjectURL(a.href); };
$('#export-json').onclick = () => download('altitude-export.json',
  JSON.stringify({ ...exportBundle({ entries, trips, days, activities, checkins, promptTimes,
      prefs: { currentTripId, viewerTripId, layers, activeTab } }), sync: syncEngine.exportState() },
    null, 2), 'application/json');
$('#export-csv').onclick = () => download('altitude-entries.csv', entriesToCsv(entries), 'text/csv');
$('#export-checkins-csv').onclick = () =>
  download('altitude-checkins.csv', checkinsToCsv(checkins), 'text/csv');
$('#import').addEventListener('change', async ev => {
  const file = ev.target.files[0]; if (!file) return; const text = await file.text();
  if (file.name.endsWith('.csv')) {
    const rows = parseCsv(text);
    if (rows.length && isCheckinCsvHeader(Object.keys(rows[0])))
      for (const c of rows) await store.checkins.put(normalizeCheckin(c));
    else for (const e of rows) await store.entries.put(normalizeEntry(e));
  } else {
    const b = parseBundle(text); // v3, v2 (no check-ins), or bare entries array
    try { const raw = JSON.parse(text); if (raw.sync) { await syncEngine.importState(raw.sync); } } catch {}
    for (const e of b.entries) await store.entries.put(normalizeEntry(e));
    for (const t of b.trips) await store.trips.put(normalizeTrip(t));
    for (const d of b.days) await store.days.put(normalizeDay(d));
    for (const a of b.activities) await store.activities.put(a);
    for (const c of b.checkins) await store.checkins.put(normalizeCheckin(c));
    if (b.prefs) { currentTripId = b.prefs.currentTripId ?? currentTripId;
      viewerTripId = b.prefs.viewerTripId ?? viewerTripId;
      if (b.prefs.layers) { layers = { ...normalizeLayers(b.prefs.layers), planned: true, symptoms: true }; syncLayerInputs(); } }
    if (b.promptTimes) { promptTimes = normalizePromptTimes(b.promptTimes);
      await store.settings.put({ id: 'prompt-times', promptTimes }); syncPromptInputs(); }
  }
  await refresh(); await applyTripMigration();
});
// Rotation (Mark, Dec 17): long graphs go landscape with the phone.
// Resize can fire before the new layout settles (and some browsers only
// fire orientationchange), so coalesce every signal into one redraw on
// the next frame, when canvas clientWidth/Height are final.
let redrawQueued = false;
function scheduleRedraw() {
  if (redrawQueued) return; redrawQueued = true;
  requestAnimationFrame(() => { redrawQueued = false; render(); });
}
addEventListener('resize', scheduleRedraw);
globalThis.matchMedia?.('(prefers-color-scheme: dark)')
  .addEventListener?.('change', scheduleRedraw);
addEventListener('orientationchange', scheduleRedraw);
screen.orientation?.addEventListener?.('change', scheduleRedraw);
visualViewport?.addEventListener?.('resize', scheduleRedraw);
function syncPromptInputs() {
  for (const c of CONTEXTS) $(`#prompt-${c}`).value = promptTimes[c];
}
if ('serviceWorker' in navigator) {
  // New SW taking control means new code is cached: reload once so the
  // running page matches it (Dec 17 stale-shell tooltip miss).
  let swReloaded = false, swReloadTimer = null;
  const hadController = !!navigator.serviceWorker.controller;
  const reloadForNewSw = () => {
    if (swReloaded) return;
    try { sessionStorage.setItem('altitude-sw-reload',
      String(Date.now())); } catch {}
    swReloaded = true; location.reload();
  };
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || swReloaded || !navigator.serviceWorker.controller) return;
    // Rapid pushes: don't reload more than once per 30s, but NEVER drop
    // the reload — defer it. Returning here stranded Mark on the old
    // shell (v115 drag fix live, his page still pre-drag code, Dec 17).
    let wait = 0;
    try { const last = +sessionStorage.getItem('altitude-sw-reload') || 0;
      wait = 30000 - (Date.now() - last); } catch {}
    if (wait > 0) {
      if (!swReloadTimer)
        swReloadTimer = setTimeout(reloadForNewSw, wait + 250);
      return;
    }
    reloadForNewSw();
  });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' })
    .then(reg => reg.update()).catch(() => {});
}
(async () => {
  try {
    const settings = await store.settings.all();
    const saved = settings.find(s => s.id === 'prompt-times');
    if (saved) promptTimes = normalizePromptTimes(saved.promptTimes);
    const savedUnits = settings.find(s => s.id === 'units');
    if (savedUnits) units = normalizeUnitSystem(savedUnits.units);
    const prefs = settings.find(s => s.id === 'graph-prefs');
    if (prefs) { layers = { ...normalizeLayers(prefs.layers), planned: true, symptoms: true };
      if (prefs.tripId) currentTripId = prefs.tripId; syncLayerInputs(); }
  } catch { /* defaults */ }
  syncPromptInputs(); applyUnitsUI();
  $('#checkin-date').value = localDateStr();
  await refresh();
  await applyTripMigration();
  // SpO2 seed merge on EVERY load (Mark Dec 17): seed-data.json grows as
  // Wombie logs readings; loading only into an empty DB stranded Dec
  // 15-17 readings. Missing/changed seed rows apply; manual edits and
  // post-apply deletions (appliedIds tombstone) are preserved.
  try {
    // no-store: HTTP/SW cache served a stale seed file Dec 17.
    const seed = await (await fetch('seed-data.json', { cache: 'no-store' })).json();
    const settings = await store.settings.all();
    const rec = settings.find(x => x.id === 'spo2-seed');
    const appliedIds = rec?.appliedIds || [];
    // v65 one-time migration: Dec 15-17 SpO2 + Feeling panel stranded
    // on Mark's DB despite v56/v57. Force every seed row past any
    // tombstone, reset layer prefs + date range, then verify rows
    // actually landed before recording appliedIds.
    const mig65 = settings.some(x => x.id === 'migration-v65');
    if (!mig65) {
      layers = { ...layers, spo2Morning: true, spo2Midday: true, spo2Evening: true, watch: true, symptoms: true, planned: true };
      dateRange = null; syncLayerInputs(); persistGraphPrefs();
    }
    const fresh = await store.entries.all();
    const toApply = seedSpo2ToApply(seed, fresh, appliedIds,
      mig65 ? {} : { forceIds: seed.map(e => e.id) });
    for (const e of toApply) await store.entries.put(normalizeEntry(e));
    const landed = new Set((await store.entries.all()).map(e => e.id));
    const verifiedIds = seed.map(e => e.id).filter(id => landed.has(id));
    const allIds = [...new Set([...appliedIds, ...verifiedIds])];
    if (toApply.length || allIds.length !== appliedIds.length)
      await store.settings.put({ id: 'spo2-seed', appliedIds: allIds });
    if (!mig65 && verifiedIds.length === seed.length)
      await store.settings.put({ id: 'migration-v65', at: new Date().toISOString() });
    await refresh();
  } catch (e) { console.error('spo2 seed merge', e); render(); }
  try { await loadTripSeed(); } catch { /* offline seed unavailable */ }
  // SF final day seed fix: workbook sleep 0 / max 8000 was cabin altitude;
  // home is ~50/50, cabin excluded (as Dec 11). Only the stale seed row.
  try {
    const stale = days.filter(d => d.date === '2027-01-24' && d.kind !== 'actual'
      && d.sleepFt === 0 && d.maxFt === 8000);
    for (const sf of stale) await store.days.put({ ...sf, sleepFt: 50, maxFt: 50,
      notes: 'Home ~50 ft; flight cabin altitude excluded.' });
    if (stale.length) await refresh();
  } catch { /* best-effort */ }
  // Existing preview DBs: backfill Dec 1-15 actual seed once (idempotent).
  try {
    const toApply = seedActualsToApply(days.filter(
      d => d.tripId === 'south-america-2026-27' && d.kind === 'actual'));
    if (trips.some(t => t.id === 'south-america-2026-27') && toApply.length) {
      for (const d of toApply) await store.days.put(normalizeDay(d));
      await refresh();
    }
  } catch { /* seed backfill is best-effort */ }
  // Garmin Dec 10-16 seed: synced fields pre-fill/merge; differing manual
  // values govern and surface once in the conflict dialogue.
  try {
    const { records, conflicts } = seedGarminMerges(await store.checkins.all());
    for (const c of records) await store.checkins.put(normalizeCheckin(c));
    if (records.length) await refresh();
    if (conflicts.length) {
      const fp = conflicts.map(c => `${c.date}|${c.field}|${c.manual}|${c.synced}`).join(';');
      const seen = (await store.settings.all()).find(x => x.id === 'sync-conflicts-seen');
      if (seen?.fingerprint !== fp) showSyncConflicts(conflicts, async () =>
        store.settings.put({ id: 'sync-conflicts-seen', fingerprint: fp }));
    }
  } catch { /* garmin seed backfill is best-effort */ }
  loadCheckinForm(localDateStr(), suggestedContext({ checkins, promptTimes }));
  renderDueBanner(); setTab(activeTab);
})();

// Manual vs synced discrepancy dialogue: manual governs by default; the
// user picks per field which value stands. No backend involved — this runs
// on imported/seeded sync data already on-device.
let pendingSyncConflicts = [], pendingSyncDone = null;
function showSyncConflicts(conflicts, onDone = null) {
  pendingSyncConflicts = conflicts; pendingSyncDone = onDone;
  const dlg = $('#sync-conflicts'); if (!dlg) return;
  $('#sync-conflicts-list').innerHTML = conflicts.map((c, i) => `
    <fieldset><legend>${esc(c.date)} ${esc(c.context)} — ${esc(c.label)}</legend>
    <label><input type="radio" name="sc-${i}" value="manual" checked>
      Keep mine: <strong>${esc(c.manual)}</strong></label>
    <label><input type="radio" name="sc-${i}" value="synced">
      Use synced (${esc(c.source)}): <strong>${esc(c.synced)}</strong></label>
    </fieldset>`).join('');
  if (typeof dlg.showModal === 'function' && !dlg.open) dlg.showModal();
  else dlg.setAttribute('open', '');
}
async function applySyncConflictChoices() {
  const byCheckin = new Map();
  pendingSyncConflicts.forEach((c, i) => {
    const choice = document.querySelector(`input[name="sc-${i}"]:checked`)?.value || 'manual';
    if (!byCheckin.has(c.checkinId)) byCheckin.set(c.checkinId, {});
    byCheckin.get(c.checkinId)[c.field] = { choice, synced: c.synced, source: c.source };
  });
  for (const [id, fields] of byCheckin) {
    const cur = (await store.checkins.all()).find(c => c.id === id);
    if (!cur) continue;
    const syncedRow = { date: cur.date, context: cur.context };
    const choices = {};
    for (const [field, v] of Object.entries(fields)) {
      syncedRow[field] = v.synced; choices[field] = v.choice;
    }
    const m = mergeSyncedWatchFields(cur, syncedRow,
      { source: Object.values(fields)[0].source, choices });
    await store.checkins.put(m.record);
  }
  pendingSyncConflicts = [];
  await refresh();
  loadCheckinForm($('#checkin-date').value || localDateStr(), ciContext);
  if (pendingSyncDone) { const done = pendingSyncDone; pendingSyncDone = null; await done(); }
}
$('#sync-conflicts-apply')?.addEventListener('click', async () => {
  $('#sync-conflicts')?.close?.(); await applySyncConflictChoices();
});
$('#sync-conflicts-later')?.addEventListener('click', async () => {
  $('#sync-conflicts')?.close?.();
  pendingSyncConflicts = []; // manual values govern
  if (pendingSyncDone) { const done = pendingSyncDone; pendingSyncDone = null; await done(); }
});


// Manual sync + altitude stamp (Mark, Dec 30). Sync is explicit and
// honest: connectivity checked first, no polling/retry loops (battery),
// auto-check only on load / regaining reception and only when a backend
// is configured. With none configured (today) it says so plainly and
// points at manual entry / file import — never a fake sync, never any
// Strava/Garmin key in the page. Last-updated per source is persisted
// and shown; only a real successful sync would record a time.
function renderLastSync() {
  const el = $('#last-updated-status'); if (!el) return;
  const last = readLastSync();
  el.textContent = [lastSyncLine('strava', last, !backendEnabled()),
    lastSyncLine('garmin', last, !backendEnabled())].join(' · ');
}
async function syncNow(statusEl) {
  const say = msg => { if (statusEl) statusEl.textContent = msg;
    const n = $('#backend-notice'); if (n) n.textContent = msg;
    renderLastSync(); };
  if (navigator.onLine === false) {
    say('Offline — sync skipped. Manual entry and file import work offline.');
    return;
  }
  if (!backendEnabled()) { say(backendUnavailableNotice()); return; }
  say('Checking account sync…');
  const r = await probeBackend();
  say(r.state === 'ready'
    ? 'Account sync backend is reachable. Sign-in is not wired up yet.'
    : "Account sync backend isn't reachable. Manual entry and file import work offline.");
}
document.querySelectorAll('.sync-now').forEach(b =>
  b.addEventListener('click', () => syncNow($('#stamp-status'))));
$('#sync-now-settings')?.addEventListener('click', () =>
  syncNow($('#backend-notice')));
renderLastSync();
// Auto-check only with reception and a configured backend: once on
// load if online, and once when reception returns. No timers/polling.
if (backendEnabled() && navigator.onLine !== false)
  syncNow($('#stamp-status'));
window.addEventListener('online', () => {
  if (backendEnabled()) syncNow($('#stamp-status'));
});

// Stamp, two taps, fully offline: tap Stamp altitude (reads barometer
// if exposed, else GPS), tap Sleeping or High point to save. Time of
// day only highlights the likely choice. No phone altitude -> type it,
// then tap the classification.
$('#stamp-altitude')?.addEventListener('click', async () => {
  const dlg = $('#stamp-dialog'); if (!dlg) return;
  const kind = suggestedStampKind();
  dlg.querySelectorAll('[data-stamp-kind]').forEach(b =>
    b.classList.toggle('suggested', b.dataset.stampKind === kind));
  $('#stamp-error').textContent = '';
  $('#stamp-altitude-input').value = '';
  $('#stamp-reading').textContent = 'Reading current altitude…';
  if (typeof dlg.showModal === 'function') dlg.showModal();
  else dlg.setAttribute('open', '');
  try {
    let m = null, note = '';
    if (detectBarometer().available) {
      const { pressureHpa } = await readBarometerOnce();
      m = pressureToAltitudeM(pressureHpa, Number($('#qnh')?.value) || 1013.25);
      note = `Barometer altitude ${formatAltitudeM(m, units)} — tap Sleeping or High point.`;
    } else {
      const r = await readGpsAltitude();
      if (r.altitudeM == null) throw new Error('GPS fix but no altitude');
      m = r.altitudeM;
      note = `GPS altitude ${formatAltitudeM(m, units)}` +
        (r.altitudeAccuracyM != null
          ? ` (±${formatAltitudeM(r.altitudeAccuracyM, units)} vertical, approximate)`
          : ' (approximate)') +
        ' — tap Sleeping or High point.';
    }
    $('#stamp-altitude-input').value = ftToAltitudeInput(m / 0.3048, units);
    $('#stamp-reading').textContent = note;
  } catch (err) {
    $('#stamp-reading').textContent =
      `${err.message}. Type your current altitude, then tap Sleeping or High point.`;
  }
});
$('#stamp-cancel')?.addEventListener('click', () => $('#stamp-dialog')?.close?.());
document.querySelectorAll('[data-stamp-kind]').forEach(btn =>
  btn.addEventListener('click', async () => {
    const err = $('#stamp-error');
    try {
      if (!currentTripId) throw new Error('Load/select a trip first');
      const kind = btn.dataset.stampKind;
      const altitudeFt = altitudeInputToFt($('#stamp-altitude-input').value, units);
      const date = localDateStr();
      const existing = days.find(d => d.tripId === currentTripId
        && d.kind === 'actual' && d.date === date) || null;
      const planned = days.find(d => d.tripId === currentTripId
        && d.kind !== 'actual' && d.date === date) || null;
      await store.days.put(applyStamp({ existing, planned,
        tripId: currentTripId, date, kind, altitudeFt, id: newId() }));
      $('#stamp-dialog')?.close?.();
      await refresh();
      $('#stamp-status').textContent =
        `Stamped ${kind === 'sleep' ? 'sleeping' : 'high point'} altitude ` +
        `${formatAltitudeFt(altitudeFt, units)} for ${date}.`;
    } catch (e) { if (err) err.textContent = e.message; }
  }));

// Connect accounts: sync needs the backend; without it, say so briefly
// and point at manual/file import (no dead-end OAuth, no fake sync).
try {
  const notice = () => {
    const el = $('#backend-notice');
    const msg = backendUnavailableNotice();
    if (el && msg) { el.textContent = msg; el.scrollIntoView({ block: 'nearest' }); }
    return !!msg;
  };
  if (backendEnabled()) {
    probeBackend().then(r => {
      const el = $('#backend-notice'); if (!el) return;
      el.textContent = r.state === 'ready'
        ? 'Account sync backend is reachable. Sign-in is not wired up yet.'
        : "Account sync backend isn't reachable. Manual entry and file import work offline.";
    }).catch(() => {});
  }
  $('#strava-authorize')?.addEventListener('click', () => {
    if (notice()) return;
    $('#strava-status').textContent = 'Sign-in is not wired up yet.';
  });
  $('#garmin-connect')?.addEventListener('click', () => {
    if (notice()) return;
    $('#garmin-json-status').textContent = 'Garmin sync is not wired up yet.';
  });
  $('#garmin-json-import')?.addEventListener('change', async e => {
    const f = e.target.files?.[0]; if (!f) return;
    const parsed = parseGarminDailyJson(await f.text());
    if (!parsed.ok) {
      $('#garmin-json-status').textContent = 'Could not import: ' + parsed.error; return;
    }
    // Synced fields pre-fill/merge into each morning check-in; differing
    // manual values govern unless resolved in the conflict dialogue.
    const conflicts = []; let merged = 0;
    for (const row of parsed.rows) {
      const cur = findCheckinFor(await store.checkins.all(), row.date, 'morning');
      const m = mergeSyncedWatchFields(cur, row, { source: 'garmin-import' });
      conflicts.push(...m.conflicts);
      if (!cur || m.applied.length) { await store.checkins.put(m.record); merged++; }
    }
    await refresh();
    loadCheckinForm($('#checkin-date').value || localDateStr(), ciContext);
    $('#garmin-json-status').textContent =
      `Merged ${merged} day(s) from Garmin export.` +
      (conflicts.length ? ` ${conflicts.length} value(s) differ from your manual entries.` : '');
    if (conflicts.length) showSyncConflicts(conflicts);
  });
} catch {}
