// Graph tab: interactive altitude + acclimatization chart.
// SA (altitude you can sleep at) + CA (altitude you can climb to) are the
// prominent decision curves; AA_effective is secondary (thin, faded,
// default off). Recorded sleep/highpoint, planned sleep/max — assumed past
// (from recorded actuals) + projected future
// (plan continuing from the recorded state). Drag/tap to scrub a day;
// prior trips overlay by trip-day number. Drawn with plain Views (rotated
// line segments) — no chart/SVG dependency to break the EAS build.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ScrollView, Text, View, type GestureResponderEvent } from 'react-native';
import { localDateStr } from '../core/checkins.ts';
import {
  buildGraphSeries, dayDivides, LAYERS, nearestIndex, normalizeLayers,
  priorTripAaSeries, yTicks, type GraphPoint, type LayerKey, type Layers,
} from '../core/graph.ts';
import { mergePlannedActual } from '../core/trips.ts';
import { formatAltitudeAxisFt, formatAltitudeFt, type UnitSystem } from '../core/units.ts';
import { getSetting, listDays, listSpo2, setSetting, type Spo2Entry } from '../db.ts';
import { ensureSeedLeadville } from '../seedLeadville.ts';
import { PRIOR_TRIPS } from '../seedPriorTrips.ts';
import { Chip, Note, colors, s } from '../ui.tsx';

const CH = 330; // chart height
// Legend order = importance: SA, CA, sleep, highpoint, planned, AA last.
const SERIES = {
  sa: { label: 'SA — can sleep at', color: '#35d07f' },
  ca: { label: 'CA — can climb to', color: '#b388ff' },
  sleep: { label: 'Recorded sleep', color: '#7fd08c' },
  highpoint: { label: 'Recorded highpoint', color: '#ffb454' },
  planned: { label: 'Planned (incl. original SA/CA faint)', color: '#6ea8c9' },
  aa: { label: 'AA effective (secondary)', color: '#ff9a8a' },
  spo2: { label: 'SpO2', color: '#2ad4a7' },
  symptoms: { label: 'Feeling composite', color: '#ff6b6b' },
  prior: { label: 'Selected trip SA/CA', color: '#e8f1f6' },
} as const;
type SeriesKey = keyof typeof SERIES;

function Segment({ x1, y1, x2, y2, color, width = 2, opacity = 1 }: {
  x1: number; y1: number; x2: number; y2: number;
  color: string; width?: number; opacity?: number;
}) {
  const len = Math.hypot(x2 - x1, y2 - y1);
  if (!Number.isFinite(len) || len < 0.5) return null;
  const ang = Math.atan2(y2 - y1, x2 - x1);
  return (
    <View pointerEvents="none" style={{
      position: 'absolute', left: (x1 + x2) / 2 - len / 2,
      top: (y1 + y2) / 2 - width / 2, width: len, height: width,
      borderRadius: width / 2, backgroundColor: color, opacity,
      transform: [{ rotate: `${ang}rad` }],
    }} />
  );
}
function Dot({ x, y, color, r = 3.5 }: { x: number; y: number; color: string; r?: number }) {
  return (
    <View pointerEvents="none" style={{
      position: 'absolute', left: x - r, top: y - r, width: r * 2, height: r * 2,
      borderRadius: r, backgroundColor: color, borderColor: colors.bg, borderWidth: 1,
    }} />
  );
}

export default function Graph({ units, active }: { units: UnitSystem; active: boolean }) {
  const [points, setPoints] = useState<GraphPoint[]>([]);
  const [spo2, setSpo2] = useState<Spo2Entry[]>([]);
  const [width, setWidth] = useState(340);
  const [sel, setSel] = useState<number | null>(null); // index into visible
  // Shared persisted layer set (same keys as PWA) + remembered trip.
  const [layers, setLayers] = useState<Layers>(() => normalizeLayers(null));
  const [showPrior, setShowPrior] = useState(true);
  const show: Record<SeriesKey, boolean> = { ...layers, prior: showPrior };
  const [priorId, setPriorId] = useState<string | null>(null);
  const [window14, setWindow14] = useState(false);
  const today = localDateStr();

  const load = useCallback(async () => {
    try {
      const [savedLayers, savedTrip] = await Promise.all([
        getSetting('graphLayers'), getSetting('graphTripId')]);
      if (savedLayers) setLayers(normalizeLayers(JSON.parse(savedLayers)));
      if (savedTrip) setPriorId(savedTrip === 'none' ? null : savedTrip);
    } catch { /* defaults */ }
    await ensureSeedLeadville();
    const [planned, actual, readings] = await Promise.all([
      listDays('planned'), listDays('actual'), listSpo2(5000)]);
    const merged = mergePlannedActual(planned, actual);
    setPoints(buildGraphSeries(merged, today).points);
    setSpo2(readings);
  }, [today]);
  useEffect(() => { if (active) load().catch(() => {}); }, [active, load]);

  const todayIdx = points.findIndex(p => p.isToday);
  const visible = useMemo(() => {
    if (!window14 || todayIdx < 0) return points;
    return points.slice(0, Math.min(points.length, todayIdx + 15));
  }, [points, window14, todayIdx]);
  const selIdx = sel != null && sel < visible.length ? sel
    : (todayIdx >= 0 && todayIdx < visible.length ? todayIdx : visible.length - 1);
  const selected = visible[selIdx];

  const prior = useMemo(() => {
    const t = PRIOR_TRIPS.find(p => p.id === priorId);
    return t ? priorTripAaSeries(t.days) : [];
  }, [priorId]);

  // Y scale over visible series actually shown (CA only when toggled on).
  const { yMin, yMax } = useMemo(() => {
    const vals: number[] = [];
    for (const p of visible) {
      if (show.sleep && p.actualSleepFt != null) vals.push(p.actualSleepFt);
      if (show.highpoint && p.actualMaxFt != null) vals.push(p.actualMaxFt);
      if (show.planned && p.plannedSleepFt != null) vals.push(p.plannedSleepFt);
      if (show.planned && p.plannedMaxFt != null) vals.push(p.plannedMaxFt);
      if (show.aa && p.aaEffectiveFt != null) vals.push(p.aaEffectiveFt);
      if (show.sa && p.saFt != null) vals.push(p.saFt);
      if (show.ca && p.caFt != null) vals.push(p.caFt);
    }
    if (show.prior) for (const p of prior) vals.push(p.saFt, p.caFt);
    const lo = vals.length ? Math.min(...vals) : 0;
    const hi = vals.length ? Math.max(...vals) : 10000;
    const pad = Math.max(400, (hi - lo) * 0.06);
    return { yMin: Math.max(0, Math.floor((lo - pad) / 1000) * 1000),
      yMax: Math.ceil((hi + pad) / 1000) * 1000 };
  }, [visible, show, prior]);

  const padL = 44, padR = 8, padT = 10, padB = 32;
  const plotW = Math.max(50, width - padL - padR);
  const plotH = CH - padT - padB;
  const X = (i: number) => padL + (visible.length <= 1 ? plotW / 2
    : (i / (visible.length - 1)) * plotW);
  const Y = (ft: number) => padT + (1 - (ft - yMin) / Math.max(1, yMax - yMin)) * plotH;
  // Spreadsheet-style day divides: light line at every day boundary,
  // stronger Mondays + today, minor tick per day, adaptive date labels.
  const divides = dayDivides(visible.map(p => p.date),
    { plotWidth: plotW, today });

  const line = (get: (p: GraphPoint) => number | null, color: string,
    w = 2, opacity = 1, dots = false) => {
    const els: React.ReactNode[] = [];
    let prev: { i: number; v: number } | null = null;
    visible.forEach((p, i) => {
      const v = get(p);
      if (v == null) { prev = null; return; }
      if (prev) els.push(<Segment key={`s${i}`} x1={X(prev.i)} y1={Y(prev.v)}
        x2={X(i)} y2={Y(v)} color={color} width={w} opacity={opacity} />);
      if (dots) els.push(<Dot key={`d${i}`} x={X(i)} y={Y(v)} color={color} />);
      prev = { i, v };
    });
    return els;
  };

  const scrub = (e: GestureResponderEvent) => {
    const x = e.nativeEvent.locationX;
    setSel(nearestIndex((x - padL) / plotW, visible.length));
  };
  const fmtDate = (d: string | null) => d
    ? new Date(`${d}T12:00:00`).toLocaleDateString('en-US',
      { month: 'short', day: 'numeric' }) : '—';
  const dayReadings = selected?.date
    ? spo2.filter(r => r.timestamp.startsWith(selected.date as string)) : [];
  const toggle = (k: SeriesKey) => {
    if (k === 'prior') { setShowPrior(v => !v); return; }
    setLayers(v => { const next = normalizeLayers({ ...v, [k]: !v[k as LayerKey] });
      setSetting('graphLayers', JSON.stringify(next)).catch(() => {}); return next; });
  };
  const selectTrip = (id: string | null) => { setPriorId(id);
    setSetting('graphTripId', id ?? 'none').catch(() => {}); };

  return (
    <ScrollView style={s.screen} contentContainerStyle={{ paddingBottom: 40 }}>
      <Text style={s.h1}>Graph</Text>
      <Text style={s.muted}>
        <Text style={{ color: SERIES.sa.color, fontWeight: '700' }}>
          SA = altitude you can sleep at</Text>
        {' · '}
        <Text style={{ color: SERIES.ca.color, fontWeight: '700' }}>
          CA = altitude you can climb to</Text>
        {' — the thick curves. Recorded sleep &amp; highpoint, planned days; '}
        AA effective is secondary (off by default). Past = assumed from your
        recorded trend; future = projected on plan. Drag across the chart.
      </Text>

      <View style={[s.row, { marginTop: 10 }]}>
        <Chip label="Whole trip" active={!window14} onPress={() => setWindow14(false)} />
        <Chip label="Past + 14 days" active={window14} onPress={() => setWindow14(true)} />
      </View>

      <View
        onLayout={e => setWidth(e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={scrub}
        onResponderMove={scrub}
        style={{ height: CH, marginTop: 8, backgroundColor: '#0e2436',
          borderRadius: 12, borderColor: colors.line, borderWidth: 1,
          overflow: 'hidden' }}>
        {yTicks(yMin, yMax).map(t => (
          <React.Fragment key={t}>
            <View pointerEvents="none" style={{ position: 'absolute', left: padL,
              right: padR, top: Y(t), height: 1, backgroundColor: colors.line, opacity: 0.55 }} />
            <Text style={{ position: 'absolute', left: 2,
              top: Y(t) - 7, width: padL - 6, textAlign: 'right',
              color: colors.muted, fontSize: 10 }}>
              {formatAltitudeAxisFt(t, units)}
            </Text>
          </React.Fragment>
        ))}
        {divides.map(d => d.boundaryIndex != null && (
          <View key={`div${d.index}`} pointerEvents="none" style={{
            position: 'absolute', left: X(d.boundaryIndex), top: padT,
            height: plotH, width: d.kind === 'day' ? 1 : 1.5,
            backgroundColor: d.kind === 'today' ? colors.accent : '#ffffff',
            opacity: d.kind === 'today' ? 0.7 : d.kind === 'week' ? 0.28 : 0.1 }} />
        ))}
        <View pointerEvents="none" style={{ position: 'absolute', left: padL,
          right: padR, top: padT + plotH, height: 1,
          backgroundColor: colors.line, opacity: 0.8 }} />
        {divides.map(d => (
          <View key={`tick${d.index}`} pointerEvents="none" style={{
            position: 'absolute', left: X(d.index), top: padT + plotH,
            width: 1, height: d.major ? 8 : 4,
            backgroundColor: colors.muted, opacity: d.major ? 0.9 : 0.5 }} />
        ))}
        {/* future shading + today line */}
        {todayIdx >= 0 && todayIdx < visible.length && (
          <>
            <View pointerEvents="none" style={{ position: 'absolute',
              left: X(todayIdx), right: 0, top: 0, bottom: padB,
              backgroundColor: '#ffffff', opacity: 0.045 }} />
            <View pointerEvents="none" style={{ position: 'absolute',
              left: X(todayIdx), top: 0, bottom: padB, width: 1,
              backgroundColor: colors.accent, opacity: 0.8 }} />
            <Text style={{ position: 'absolute',
              left: X(todayIdx) + 3, top: 3, color: colors.accent, fontSize: 10 }}>
              today →
            </Text>
          </>
        )}
        {show.aa && line(p => (p.phase === 'past' ? p.aaEffectiveFt : null),
          SERIES.aa.color, 1.25, 0.45)}
        {show.aa && line(p => (p.phase === 'future' || p.isToday ? p.aaEffectiveFt : null),
          SERIES.aa.color, 1.25, 0.3)}
        {show.sa && line(p => p.saFt, SERIES.sa.color, 4, 1)}
        {show.ca && line(p => p.caFt, SERIES.ca.color, 4, 1)}
        {show.planned && line(p => p.plannedMaxFt, '#3f6d8c', 1.5, 0.8)}
        {show.planned && line(p => p.plannedSleepFt, SERIES.planned.color, 2, 0.9)}
        {show.planned && show.sa && line(p => p.plannedSaFt, SERIES.sa.color, 1.5, 0.35)}
        {show.planned && show.ca && line(p => p.plannedCaFt, SERIES.ca.color, 1.5, 0.35)}
        {show.prior && prior.length > 0 && (['saFt', 'caFt'] as const).map(field =>
          prior.slice(0, visible.length).map((p, i, a) => i === 0 ? null : (
            <Segment key={`prior-${field}${i}`} x1={X(i - 1)} y1={Y(a[i - 1][field])}
              x2={X(i)} y2={Y(p[field])} color={SERIES.prior.color}
              width={2} opacity={0.65} />)))}
        {show.prior && show.aa && prior.length > 0 &&
          prior.slice(0, visible.length).map((p, i, a) => i === 0 ? null : (
            <Segment key={`prior-aa${i}`} x1={X(i - 1)} y1={Y(a[i - 1].aaEffectiveFt)}
              x2={X(i)} y2={Y(p.aaEffectiveFt)} color={SERIES.prior.color}
              width={1.25} opacity={0.4} />))}
        {show.highpoint && line(p => p.actualMaxFt, SERIES.highpoint.color, 2.5, 1, true)}
        {show.sleep && line(p => p.actualSleepFt, SERIES.sleep.color, 3, 1, true)}
        {show.spo2 && visible.map((p, i) => {
          const r = p.date ? spo2.find(x => x.timestamp.startsWith(p.date as string)) : null;
          return r?.spo2 != null ? <Dot key={`spo2${i}`} x={X(i)}
            y={padT + (1 - (r.spo2 - 70) / 30) * plotH} color={SERIES.spo2.color} r={3} /> : null;
        })}
        {/* selection */}
        {selected && (
          <View pointerEvents="none" style={{ position: 'absolute',
            left: X(selIdx), top: 0, bottom: padB, width: 1.5,
            backgroundColor: '#ffffff', opacity: 0.75 }} />
        )}
        {divides.map(d => d.label && (
          <Text key={`x${d.index}`} style={{ position: 'absolute',
            left: Math.min(Math.max(X(d.index) - 22, padL - 22),
              width - padR - 44),
            bottom: 6, width: 44, textAlign: 'center',
            color: colors.muted, fontSize: 10 }}>{d.label}</Text>
        ))}
      </View>

      <View style={[s.row, { marginTop: 10 }]}>
        {([...LAYERS.map(l => l.key), 'prior'] as SeriesKey[])
          .filter(k => k !== 'prior' || priorId)
          .map(k => (
            <Chip key={k} label={`${show[k] ? '●' : '○'} ${SERIES[k].label}`}
              active={show[k]} onPress={() => toggle(k)} />
          ))}
      </View>

      <Text style={s.h2}>Selected trip against the model (SA/CA by trip day, remembered)</Text>
      <View style={s.row}>
        <Chip label="None" active={!priorId} onPress={() => selectTrip(null)} />
        {PRIOR_TRIPS.map(t => (
          <Chip key={t.id} label={t.name.replace(/ \(workbook.*\)/, '')}
            active={priorId === t.id}
            onPress={() => { selectTrip(t.id); setShowPrior(true); }} />
        ))}
      </View>

      {selected && (
        <View style={[s.card, { marginTop: 14 }]}>
          <Text style={s.body}>
            {fmtDate(selected.date)}{selected.label ? ` — ${selected.label}` : ''}
            {selected.isToday ? ' · today' : ''}
            {' · '}{selected.phase === 'past'
              ? (selected.recorded ? 'recorded' : 'assumed from plan (no actual logged)')
              : 'projected on plan'}
          </Text>
          <Text style={s.muted}>
            Recorded sleep {formatAltitudeFt(selected.actualSleepFt, units)} ·
            highpoint {formatAltitudeFt(selected.actualMaxFt, units)}{'\n'}
            Planned sleep {formatAltitudeFt(selected.plannedSleepFt, units)} ·
            max {formatAltitudeFt(selected.plannedMaxFt, units)}{'\n'}
            SA can sleep at {formatAltitudeFt(selected.saFt, units)} ·
            CA can climb to {formatAltitudeFt(selected.caFt, units)} ·
            AA effective {formatAltitudeFt(selected.aaEffectiveFt, units)}{'\n'}
            Original planned SA {formatAltitudeFt(selected.plannedSaFt, units)} ·
            CA {formatAltitudeFt(selected.plannedCaFt, units)} (faint)
          </Text>
          {dayReadings.length > 0 && (
            <Text style={[s.muted, { marginTop: 6 }]}>
              SpO₂ that day: {dayReadings.map(r =>
                `${r.spo2}% (PI ${r.pi ?? '–'}%, HR ${r.hr ?? '–'})`).join(' · ')}
            </Text>
          )}
        </View>
      )}
      <Note>
        Past SA/CA run on recorded actuals where you logged them and on
        plan where you didn’t (marked “assumed”); the projection continues
        that same state into the planned future, so a harder/easier recorded
        trend shifts the future curves. Planning aid, not a safety verdict —
        symptoms win.
      </Note>
    </ScrollView>
  );
}
