// Phone track points -> per-day altitude summary. New in the native app
// (the PWA had no background GPS); replaces transcribing the Garmin:
// day max + sleep altitude are derived automatically from recorded points.
// Altitudes stored in metres here; day records convert to canonical feet.
import { mToFt } from './units.ts';
import { localDateStr } from './checkins.ts';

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

const median = (xs: number[]): number | null => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

export interface DayTrackSummary {
  date: string; points: number;
  maxAltM: number | null; maxFt: number | null;
  sleepAltM: number | null; sleepFt: number | null;
  sleepMethod: 'night-window' | 'end-of-day' | null;
  gainM: number; durationMin: number | null;
  firstTs: number | null; lastTs: number | null;
}
/** Summarize one local calendar day's points.
 *  - max: highest rolling-median (window 5) altitude, so a single GPS spike
 *    does not become the day max.
 *  - sleep: median altitude of points in the 22:00–05:00 night window when
 *    recording ran overnight; otherwise median of the day's last 5 points
 *    (where you ended up). Method is reported so it is never silent.
 *  - gain: sum of positive steps > 3 m between consecutive smoothed points. */
export function summarizeDay(points: TrackPoint[], date: string): DayTrackSummary {
  const day = points
    .filter(p => localDateStr(new Date(p.ts)) === date && pointAltM(p) != null)
    .sort((a, b) => a.ts - b.ts);
  if (!day.length) {
    return { date, points: 0, maxAltM: null, maxFt: null, sleepAltM: null,
      sleepFt: null, sleepMethod: null, gainM: 0, durationMin: null,
      firstTs: null, lastTs: null };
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
  const sleepAltM = night.length >= 3 ? median(night) : median(alts.slice(-5));
  return {
    date, points: day.length,
    maxAltM, maxFt: mToFt(maxAltM) != null ? Math.round(mToFt(maxAltM) as number) : null,
    sleepAltM,
    sleepFt: sleepAltM != null ? Math.round(mToFt(sleepAltM) as number) : null,
    sleepMethod: night.length >= 3 ? 'night-window' : 'end-of-day',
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
