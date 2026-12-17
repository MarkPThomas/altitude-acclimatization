// @ts-check
// SpO2 seed merge (Mark, Dec 17): seed-data.json grows as Wombie logs
// readings, but existing IndexedDBs only loaded it when entries was
// empty — so Dec 15-17 readings never reached Mark's screen. Merge on
// every load: add missing seed rows, upgrade changed seed rows, never
// overwrite a manual edit (source 'manual', incl. day-edit corrections
// of a seed row in place), and never resurrect a seed row the user
// deleted after it was applied (appliedIds tombstone in settings).
const FIELDS = ['timestamp','datetimeLabel','location','context',
  'contextCategory','spo2','pi','hr','altitudeFt','altitudeM','notes'];

/** Rows to write given seed rows, existing entries, previously applied ids. */
export function seedSpo2ToApply(seed = [], existing = [], appliedIds = [], opts = {}) {
  const byId = new Map((existing || []).map(e => [e.id, e]));
  const applied = new Set(appliedIds || []);
  // Versioned migration force (v65): rows Wombie logged (Dec 15-17)
  // were stranded by an appliedIds tombstone written before the rows
  // verified in DB. Forced ids apply even if tombstoned; a present
  // manual correction still wins below.
  const force = new Set(opts.forceIds || []);
  const out = [];
  for (const s of seed || []) {
    if (!s?.id) continue;
    const cur = byId.get(s.id);
    if (!cur) { if (!applied.has(s.id) || force.has(s.id)) out.push(s); continue; }
    if (cur.source === 'manual') continue; // manual correction wins
    if (FIELDS.some(f => (cur[f] ?? null) !== (s[f] ?? null)))
      out.push({ ...cur, ...Object.fromEntries(FIELDS.map(f => [f, s[f] ?? null])),
        source: s.source });
  }
  return out;
}
