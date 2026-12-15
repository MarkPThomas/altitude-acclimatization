// Phone track points -> per-day altitude summary. Recording is for the
// ACTIVITY (day max / gain) only, and even that is an optional explicit
// session: continuous recording is a battery kill and never the default.
// Altitude normally comes from snapshots — an auto snapshot fires at each
// scheduled time (morning/midday/evening) regardless, then a notification
// offers the optional feeling check-in. "Snapshot now" highpoint snapshots
// can be taken anytime (midday = whenever you're highest); multiple
// snapshots per day are kept. Sleep altitude = evening/morning snapshot;
// day max = highest timestamped snapshot (vs optional session / Garmin).
// Night-window median is fallback only.
// Altitudes stored in metres here; day records convert to canonical feet.
import { mToFt } from './units.ts';
import { isSnapshotSource, localDateStr, type CheckinContext } from './checkins.ts';

export interface TrackPoint {
  id?: string;
  ts: number;                    // epoch ms
  lat: number | null; lon: number | null;
  gpsAltM: number | null;        // WGS84 ellipsoid height, approximate
  altAccuracyM: number | null;
  accuracyM: number | null;      // horizontal
  pressureHpa: number | null;    // foreground only (barometer not in bg task)
  baroAltM: number | null;       // pressure -> altitude at stored QNH
  source: string;                // 'foreground' | 'background'
}
/** Best altitude for a point: calibrated barometer when present (smooth,
 *  weather-drift aside), else GPS. Null when neither exists. */
export const pointAltM = (p: TrackPoint): number | null => p.baroAltM ?? p.gpsAltM;

/** Foreground altitude snapshot captured in seconds at check-in time.
 *  This — not overnight recording — is how sleep altitude is gathered. */
export interface AltitudeSnapshot {
  altitudeFt: number | null; altitudeM: number | null;
  gpsAltM: number | null; baroAltM: number | null;
  pressureHpa: number | null; altAccuracyM: number | null;
  source: string; // 'check-in snapshot (barometer, calibrated)' etc.
}
/** Fuse one GPS fix + one barometer reading into a snapshot. Calibrated
 *  barometer wins (smooth, accurate); uncalibrated barometer can be off by
 *  100+ m in weather, so GPS wins then; either alone is used as-is. */
export function fuseSnapshot(input: {
  gpsAltM?: number | null; baroAltM?: number | null;
  pressureHpa?: number | null; altAccuracyM?: number | null;
  qnhCalibrated?: boolean;
}): AltitudeSnapshot {
  const gpsAltM = input.gpsAltM ?? null, baroAltM = input.baroAltM ?? null;
  let altitudeM: number | null = null, source = 'check-in snapshot (no fix)';
  if (baroAltM != null && input.qnhCalibrated) {
    altitudeM = baroAltM; source = 'check-in snapshot (barometer, calibrated)';
  } else if (gpsAltM != null) {
    altitudeM = gpsAltM; source = 'check-in snapshot (GPS)';
  } else if (baroAltM != null) {
    altitudeM = baroAltM; source = 'check-in snapshot (barometer, uncalibrated)';
  }
  const ft = altitudeM != null ? mToFt(altitudeM) : null;
  return { altitudeM, altitudeFt: ft != null ? Math.round(ft) : null,
    gpsAltM, baroAltM, pressureHpa: input.pressureHpa ?? null,
    altAccuracyM: input.altAccuracyM ?? null, source };
}

export interface CheckinAltitudeLike {
  date?: string | null; context?: CheckinContext | string;
  altitudeFt?: number | null; altitudeSource?: string; source?: string;
  timestamp?: string;
}
export type SleepMethod = 'evening-checkin' | 'morning-checkin'
  | 'night-window' | 'end-of-day' | null;
/** Sleep altitude for `date` from check-in snapshots: the evening check-in
 *  at camp sets it; next morning's check-in confirms (used when the evening
 *  one is missing). Only snapshots count — a planned-day altitude copied
 *  onto a check-in must not masquerade as a measurement. */
export function checkinSleepAltitude(
  checkins: CheckinAltitudeLike[] = [], date: string,
): { sleepFt: number; sleepAltM: number; sleepMethod: SleepMethod } | null {
  const next = new Date(`${date}T12:00:00`); next.setDate(next.getDate() + 1);
  const nextStr = localDateStr(next);
  const snap = (d: string, ctx: string) => checkins.find(c =>
    c.date === d && c.context === ctx && c.altitudeFt != null
    && isSnapshotSource(c.altitudeSource || c.source));
  const hit = snap(date, 'evening')
    ? { c: snap(date, 'evening')!, sleepMethod: 'evening-checkin' as SleepMethod }
    : snap(nextStr, 'morning')
      ? { c: snap(nextStr, 'morning')!, sleepMethod: 'morning-checkin' as SleepMethod }
      : null;
  if (!hit) return null;
  const sleepFt = Math.round(hit.c.altitudeFt as number);
  return { sleepFt, sleepAltM: sleepFt * 0.3048, sleepMethod: hit.sleepMethod };
}

/** Should the UI suggest stopping an activity recording? Yes when the
 *  phone has been essentially stationary (same place, same altitude) for
 *  `stationaryMin` minutes — you are at camp; sleep altitude will come
 *  from the evening check-in, so overnight recording buys nothing. */
export function autoStopSuggestion(
  points: TrackPoint[], now = Date.now(), stationaryMin = 30,
): { suggest: boolean; stationaryForMin: number | null; reason: string } {
  const pts = points.filter(p => pointAltM(p) != null).sort((a, b) => a.ts - b.ts);
  if (pts.length < 3) return { suggest: false, stationaryForMin: null, reason: '' };
  const last = pts[pts.length - 1];
  if (now - last.ts > 10 * 60000)
    return { suggest: true, stationaryForMin: null,
      reason: 'No new points for 10+ min — recording may have stalled or you are done.' };
  let since = last.ts;
  for (let i = pts.length - 2; i >= 0; i--) {
    const p = pts[i];
    const dAlt = Math.abs((pointAltM(p) as number) - (pointAltM(last) as number));
    const dLat = p.lat != null && last.lat != null ? Math.abs(p.lat - last.lat) : 0;
    const dLon = p.lon != null && last.lon != null ? Math.abs(p.lon - last.lon) : 0;
    if (dAlt > 15 || dLat > 0.001 || dLon > 0.001) break; // moved >~100 m / 15 m alt
    since = p.ts;
  }
  const stationaryForMin = Math.round((last.ts - since) / 60000);
  return stationaryForMin >= stationaryMin
    ? { suggest: true, stationaryForMin,
        reason: `Stationary ~${stationaryForMin} min — at camp? Stop recording; ` +
          'sleep altitude comes from your evening check-in, no overnight trace needed.' }
    : { suggest: false, stationaryForMin, reason: '' };
}

const median = (xs: number[]): number | null => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

export interface DayTrackSummary {
  date: string; points: number;
  maxAltM: number | null; maxFt: number | null;
  sleepAltM: number | null; sleepFt: number | null;
  sleepMethod: SleepMethod;
  gainM: number; durationMin: number | null;
  firstTs: number | null; lastTs: number | null;
}
/** Summarize one local calendar day's points.
 *  - max: highest rolling-median (window 5) altitude, so a single GPS spike
 *    does not become the day max.
 *  - sleep: check-in snapshot first (evening sets it, morning confirms);
 *    fallback only: median of 22:00–05:00 points if recording happened to
 *    run overnight, else median of the day's last 5 points. Method is
 *    always reported so it is never silent.
 *  - gain: sum of positive steps > 3 m between consecutive smoothed points. */
export function summarizeDay(
  points: TrackPoint[], date: string,
  opts: { checkins?: CheckinAltitudeLike[];
          snapshots?: CheckinAltitudeLike[] } = {},
): DayTrackSummary {
  const day = points
    .filter(p => localDateStr(new Date(p.ts)) === date && pointAltM(p) != null)
    .sort((a, b) => a.ts - b.ts);
  const allSnaps = [...(opts.checkins ?? []), ...(opts.snapshots ?? [])];
  const fromCheckin = checkinSleepAltitude(allSnaps, date);
  // Every timestamped snapshot for this date (scheduled auto, manual
  // check-in, highpoint "Snapshot now" — several per day allowed) counts
  // toward day max even with no recording session: highest one wins.
  const snapFts = allSnaps
    .filter(c => c.date === date && c.altitudeFt != null
      && isSnapshotSource(c.altitudeSource || c.source))
    .map(c => c.altitudeFt as number);
  const snapMaxFt = snapFts.length ? Math.max(...snapFts) : null;
  if (!day.length) {
    return { date, points: 0,
      maxAltM: snapMaxFt != null ? snapMaxFt * 0.3048 : null, maxFt: snapMaxFt,
      sleepAltM: fromCheckin?.sleepAltM ?? null,
      sleepFt: fromCheckin?.sleepFt ?? null,
      sleepMethod: fromCheckin?.sleepMethod ?? null,
      gainM: 0, durationMin: null, firstTs: null, lastTs: null };
  }
  const alts = day.map(p => pointAltM(p) as number);
  const smoothed = alts.map((_, i) =>
    median(alts.slice(Math.max(0, i - 2), Math.min(alts.length, i + 3))) as number);
  const maxAltM = Math.max(...smoothed);
  let gainM = 0;
  for (let i = 1; i < smoothed.length; i++) {
    const d = smoothed[i] - smoothed[i - 1];
    if (d > 3) gainM += d;
  }
  // Sleep night for `date` spans 22:00 on `date` to 05:00 next morning
  // (planned sleepFt = end-of-day location), so early-morning points dated
  // date+1 count toward this date's sleep, not the next day's.
  const next = new Date(`${date}T12:00:00`); next.setDate(next.getDate() + 1);
  const nextStr = localDateStr(next);
  const night = points.filter(p => {
    if (pointAltM(p) == null) return false;
    const d = new Date(p.ts), ds = localDateStr(d), h = d.getHours();
    return (ds === date && h >= 22) || (ds === nextStr && h < 5);
  }).map(p => pointAltM(p) as number);
  const trackMaxFt = Math.round(mToFt(maxAltM) as number);
  const dayMaxFt = Math.max(trackMaxFt, snapMaxFt ?? -Infinity);
  const fallbackAltM = night.length >= 3 ? median(night) : median(alts.slice(-5));
  const sleepAltM = fromCheckin?.sleepAltM ?? fallbackAltM;
  return {
    date, points: day.length,
    maxAltM: dayMaxFt === snapMaxFt && snapMaxFt != null ? snapMaxFt * 0.3048 : maxAltM,
    maxFt: dayMaxFt,
    sleepAltM,
    sleepFt: fromCheckin?.sleepFt
      ?? (sleepAltM != null ? Math.round(mToFt(sleepAltM) as number) : null),
    sleepMethod: fromCheckin?.sleepMethod
      ?? (night.length >= 3 ? 'night-window' : 'end-of-day'),
    gainM: Math.round(gainM),
    durationMin: Math.round((day[day.length - 1].ts - day[0].ts) / 60000),
    firstTs: day[0].ts, lastTs: day[day.length - 1].ts,
  };
}
/** Dates (local) that have at least one usable point, newest first. */
export function trackDates(points: TrackPoint[]): string[] {
  return [...new Set(points.filter(p => pointAltM(p) != null)
    .map(p => localDateStr(new Date(p.ts))))].sort().reverse();
}
