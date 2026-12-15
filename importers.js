// @ts-check
/**
 * @typedef {{t: number|null, eleM: number|null, hr?: number|null}} TrackPoint
 * @typedef {{id?: string, format?: string, name?: string,
 *   date?: string|null}} ActivityMeta
 * @typedef {{id: string, format: string, name: string, source: string,
 *   importedAt: string, date: string|null, startTime: string|null,
 *   endTime: string|null, durationMin: number|null, pointCount: number,
 *   maxEleM: number|null, minEleM: number|null, maxFt: number|null,
 *   gainM: number, profile: TrackPoint[]}} ActivitySummary
 */
// Offline activity-file import: GPX / TCX (XML text) and FIT (binary, library-free
// subset). Everything parses on-device; no network. See GARMIN.md for how to get
// files off a Forerunner 965 / Garmin Connect and what the API paths can(not) do.
// Output activity: {id, format, name, date, startTime, endTime, durationMin,
//   pointCount, maxEleM, minEleM, maxFt, gainM, profile:[{t, eleM, hr?}] (<=500 pts),
//   source:'garmin', importedAt}
import { newId } from './store.js';

const FT = m => m / 0.3048;
/** @param {TrackPoint[]} points @param {ActivityMeta} [meta]
 *  @returns {ActivitySummary} */
export function summarizePoints(points, meta = {}) {
  const pts = points.filter(p => p && (p.eleM != null || p.t != null));
  const eles = pts.map(p => p.eleM).filter(v => v != null && Number.isFinite(v));
  const times = pts.map(p => p.t).filter(v => v != null && Number.isFinite(v));
  let gainM = 0; // raw positive-diff sum; noisy GPS/baro inflates this — labelled approx in UI
  for (let i = 1; i < pts.length; i++)
    if (pts[i].eleM != null && pts[i - 1].eleM != null)
      gainM += Math.max(0, pts[i].eleM - pts[i - 1].eleM);
  const start = times.length ? Math.min(...times) : null;
  const end = times.length ? Math.max(...times) : null;
  const step = Math.max(1, Math.ceil(pts.length / 500));
  const profile = pts.filter((_, i) => i % step === 0 || i === pts.length - 1)
    .map(p => ({ t: p.t ?? null, eleM: p.eleM ?? null, ...(p.hr != null ? { hr: p.hr } : {}) }));
  const maxEleM = eles.length ? Math.max(...eles) : null;
  return { id: meta.id || newId(), format: meta.format || 'unknown',
    name: meta.name || '', source: 'garmin', importedAt: new Date().toISOString(),
    date: start ? new Date(start).toISOString().slice(0, 10) : (meta.date || null),
    startTime: start ? new Date(start).toISOString() : null,
    endTime: end ? new Date(end).toISOString() : null,
    durationMin: start != null && end != null ? (end - start) / 60000 : null,
    pointCount: pts.length, maxEleM, minEleM: eles.length ? Math.min(...eles) : null,
    maxFt: maxEleM != null ? FT(maxEleM) : null, gainM: Math.round(gainM), profile };
}
const tag = (block, name) => {
  const m = block.match(new RegExp(`<${name}[^>]*>([^<]*)</${name}>`, 'i'));
  return m ? m[1].trim() : null;
};
const numOrNull = v => (v == null || v === '' || Number.isNaN(Number(v)) ? null : Number(v));
const timeOrNull = v => { const t = v ? Date.parse(v) : NaN; return Number.isNaN(t) ? null : t; };

/** @param {string} text @returns {ActivitySummary} */
export function parseGpx(text) {
  const name = tag(text, 'name') || 'GPX activity';
  const points = [];
  for (const m of text.matchAll(/<trkpt\b[^>]*>([\s\S]*?)<\/trkpt>/gi)) {
    const b = m[1];
    points.push({ eleM: numOrNull(tag(b, 'ele')), t: timeOrNull(tag(b, 'time')),
      hr: numOrNull(tag(b, 'gpxtpx:hr') ?? tag(b, 'hr')) });
  }
  if (!points.length) throw new Error('GPX: no trackpoints found');
  return summarizePoints(points, { format: 'gpx', name });
}
/** @param {string} text @returns {ActivitySummary} */
export function parseTcx(text) {
  const name = tag(text, 'Id') || 'TCX activity';
  const points = [];
  for (const m of text.matchAll(/<Trackpoint>([\s\S]*?)<\/Trackpoint>/gi)) {
    const b = m[1];
    const hrBlock = b.match(/<HeartRateBpm>([\s\S]*?)<\/HeartRateBpm>/i)?.[1] || '';
    points.push({ eleM: numOrNull(tag(b, 'AltitudeMeters')),
      t: timeOrNull(tag(b, 'Time')), hr: numOrNull(tag(hrBlock, 'Value')) });
  }
  if (!points.length) throw new Error('TCX: no trackpoints found');
  return summarizePoints(points, { format: 'tcx', name });
}
// --- FIT binary subset -------------------------------------------------------
// Header (12/14 B, ".FIT" signature), then definition/data messages. We decode only
// record messages (global 20): timestamp(253), altitude(2)/enhanced_altitude(78)
// scale 5 offset 500 m, heart_rate(3), distance(5, scale 100 m). All other messages
// are skipped by their declared field sizes. Compressed-timestamp headers, developer
// fields, and big/little-endian definitions are handled. CRCs are not verified
// (documented subset — a truncated/corrupt file throws or yields fewer points).
const FIT_EPOCH_MS = Date.UTC(1989, 11, 31); // FIT timestamps: seconds since 1989-12-31 UTC
const BASE_SIZE = { 0:1,1:1,2:1,3:2,4:2,5:4,6:4,7:1,8:4,9:8,10:1,11:2,12:4,13:1,14:8,15:8,16:8 };
/** @param {ArrayBuffer|Uint8Array} buffer @returns {ActivitySummary} */
export function parseFit(buffer) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  if (bytes.length < 14) throw new Error('FIT: file too small');
  const headerSize = bytes[0];
  const sig = String.fromCharCode(...bytes.slice(8, 12));
  if (sig !== '.FIT') throw new Error('FIT: missing .FIT signature');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const dataSize = view.getUint32(4, true);
  const end = Math.min(bytes.length, headerSize + dataSize);
  const defs = new Map(); const points = [];
  let off = headerSize, lastTimestamp = null;
  const readVal = (pos, size, baseType, little) => {
    if (size === 1) return bytes[pos];
    if (size === 2) return (baseType === 3) ? view.getInt16(pos, little) : view.getUint16(pos, little);
    if (size === 4) return (baseType === 5) ? view.getInt32(pos, little) : view.getUint32(pos, little);
    if (size === 8) return Number(view.getBigUint64(pos, little));
    return null; // strings/arrays: not needed for altitude profile
  };
  while (off < end) {
    const header = bytes[off++];
    if (header & 0x80) { // compressed timestamp data message
      const local = (header >> 5) & 0x3, def = defs.get(local);
      if (!def) throw new Error('FIT: data message before definition');
      const timeOffset = header & 0x1f;
      if (lastTimestamp != null) {
        let ts = (lastTimestamp & ~0x1f) | timeOffset;
        if (ts < lastTimestamp) ts += 0x20;
        lastTimestamp = ts;
      }
      off = readData(off, def, lastTimestamp);
      continue;
    }
    const local = header & 0x0f, isDef = !!(header & 0x40), hasDev = !!(header & 0x20);
    if (isDef) {
      if (off + 5 > end) break;
      const little = bytes[off + 1] === 0;
      const globalNum = view.getUint16(off + 2, little);
      const nFields = bytes[off + 4]; off += 5;
      const fields = [];
      for (let i = 0; i < nFields; i++, off += 3)
        fields.push({ num: bytes[off], size: bytes[off + 1], baseType: bytes[off + 2] & 0x1f });
      let devSize = 0;
      if (hasDev) { const nDev = bytes[off++]; for (let i = 0; i < nDev; i++, off += 3) devSize += bytes[off + 1]; }
      defs.set(local, { globalNum, little, fields, devSize,
        totalSize: fields.reduce((s, f) => s + f.size, 0) + devSize });
    } else {
      const def = defs.get(local);
      if (!def) throw new Error('FIT: data message before definition');
      off = readData(off, def, null);
    }
  }
  function readData(pos, def, compressedTs) {
    if (def.globalNum === 20) { // record
      let p = pos, ts = compressedTs, altM = null, enhAltM = null, hr = null;
      for (const f of def.fields) {
        const v = readVal(p, f.size, f.baseType, def.little);
        if (f.num === 253 && v != null && v !== 0xffffffff) ts = v;
        else if (f.num === 2 && v != null && v !== 0xffff) altM = v / 5 - 500;
        else if (f.num === 78 && v != null && v !== 0xffffffff) enhAltM = v / 5 - 500;
        else if (f.num === 3 && v != null && v !== 0xff) hr = v;
        p += f.size;
      }
      if (ts != null) lastTimestamp = ts;
      const eleM = enhAltM ?? altM; // prefer enhanced (wider range) when present
      if (eleM != null || ts != null)
        points.push({ t: ts != null ? FIT_EPOCH_MS + ts * 1000 : null, eleM, hr });
    }
    return pos + def.totalSize;
  }
  if (!points.length) throw new Error('FIT: no record messages with altitude/time found');
  return summarizePoints(points, { format: 'fit', name: 'FIT activity' });
}
/** Dispatch by extension (content-sniff FIT signature as fallback). */
/** @param {File} file @returns {Promise<ActivitySummary>} */
export async function parseActivityFile(file) {
  const name = (file.name || '').toLowerCase();
  if (name.endsWith('.fit')) return parseFit(await file.arrayBuffer());
  const text = await file.text();
  if (name.endsWith('.gpx')) return parseGpx(text);
  if (name.endsWith('.tcx')) return parseTcx(text);
  if (text.includes('<gpx')) return parseGpx(text);
  if (text.includes('TrainingCenterDatabase')) return parseTcx(text);
  throw new Error('Unsupported file — expected .fit, .gpx, or .tcx (unzip Garmin "Export Original" first)');
}
