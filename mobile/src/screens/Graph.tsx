// Current Trip tab: interactive altitude + acclimatization chart.
// SA (altitude you can sleep at) + CA (altitude you can climb to) are the
// prominent decision curves; AA_effective is secondary (thin, faded,
// visible by default, toggleable). Recorded sleep/highpoint, planned — assumed past
// (from recorded actuals) + projected future
// (plan continuing from the recorded state). Drag/tap to scrub a day;
// prior trips overlay by trip-day number. Drawn with plain Views (rotated
// line segments) — no chart/SVG dependency to break the EAS build.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View, type GestureResponderEvent } from 'react-native';
import { localDateStr } from '../core/checkins.ts';
import {
  altitudeAxisRange, axisLegends, buildDayDetail, buildGraphSeries,
  dayDivides, dayNodes, displayPoints,
  FEELING_CATEGORIES, feelingSeries, FUTURE_GRAY, hitTestNode,
  LAYERS, LAYER_SWATCHES, nearestIndex, nodeFill, normalizeLayers,
  phaseLineStyle, priorTripAaSeries, bloodPointDetail, combinedBloodSeries,
  spo2PointDetail, todayAxisIndex, yTicks,
  type DayNode, type Spo2Point,
  type GraphPoint, type LayerKey, type FeelingMode, type Layers,
} from '../core/graph.ts';
import type { Checkin } from '../core/checkins.ts';
import { mergePlannedActual } from '../core/trips.ts';
import { formatAltitudeAxisFt, type UnitSystem } from '../core/units.ts';
import { getSetting, listCheckins, listDays, listSpo2, setSetting, type Spo2Entry } from '../db.ts';
import { ensureSeedLeadville } from '../seedLeadville.ts';
import { PRIOR_TRIPS } from '../seedPriorTrips.ts';
import { SEED_TRIP } from '../seedPlanned.ts';
import { Chip, Note, colors, s } from '../ui.tsx';
import TripTitle from './TripTitle.tsx';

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
  watch: { label: 'HR / HRV (right axes)', color: '#e8b13a' },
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

// Day node: circle = sleep, diamond = highpoint (triangle on PWA canvas).
// Filled = recorded, planned = stroke only (NO fill), half-filled = assumed.
function NodeMark({ x, y, node, selected }: {
  x: number; y: number; node: DayNode; selected: boolean;
}) {
  const color = node.series === 'sleep' ? SERIES.sleep.color : SERIES.highpoint.color;
  const r = node.primary ? 5.5 : 4;
  const diamond = node.series === 'highpoint';
  return (
    <View pointerEvents="none" style={{
      position: 'absolute', left: x - r, top: y - r, width: r * 2, height: r * 2,
      borderRadius: diamond ? 1.5 : r, borderColor: color, borderWidth: 2,
      backgroundColor: nodeFill(node.kind) === 'filled' ? color : 'transparent',
      overflow: 'hidden',
      transform: diamond ? [{ rotate: '45deg' }] : undefined,
      ...(selected ? { borderColor: '#ffffff', borderWidth: 2.5 } : {}),
    }}>
      {node.kind === 'assumed' && (
        <View style={{ position: 'absolute', left: 0, top: 0,
          width: r, height: r * 2, backgroundColor: color }} />
      )}
    </View>
  );
}

// Legend chip with sample line swatch: color/thickness/dash/opacity/marker.
function LegendChip({ label, active, onPress, swatch }: {
  label: string; active: boolean; onPress: () => void;
  swatch: { color: string; width: number; dash: readonly number[];
    alpha: number; marker: string | null };
}) {
  const markerChar = swatch.marker === 'circle-filled' ? '●'
    : swatch.marker === 'diamond-filled' ? '◆'
    : swatch.marker === 'circle-hollow' ? '○'
    : swatch.marker === 'context' ? '●' : null;
  return (
    <Pressable onPress={onPress} style={{
      flexDirection: 'row', alignItems: 'center', gap: 6,
      backgroundColor: active ? colors.accent : '#0e2436',
      borderColor: colors.line, borderWidth: 1, borderRadius: 999,
      paddingHorizontal: 12, paddingVertical: 6 }}>
      {swatch.marker === 'area' ? (
        <View style={{ width: 28, height: 9, backgroundColor: swatch.color,
          opacity: swatch.alpha }} />
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2,
          opacity: swatch.alpha }}>
          {(swatch.dash.length ? [10, 4, 10] : [28]).map((w, i) => (
            <View key={i} style={{ width: w, height: swatch.width,
              backgroundColor: swatch.color, borderRadius: swatch.width / 2 }} />
          ))}
          {markerChar && <Text style={{ color: swatch.color, fontSize: 11 }}>
            {markerChar}</Text>}
        </View>
      )}
      <Text style={{ color: active ? '#14202a' : colors.ink, fontSize: 13,
        fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
}
// SpO2 context marker; hollow red = PI suspect.
function Spo2Mark({ pt, x, y }: { pt: Spo2Point; x: number; y: number }) {
  const color = pt.suspect ? '#ff5a4d' : SERIES.spo2.color;
  if (pt.shape === 'cross' || pt.shape === 'triangle')
    return <Text pointerEvents="none" style={{ position: 'absolute',
      left: x - 6, top: y - 8, color, fontSize: 13, fontWeight: '700' }}>
      {pt.shape === 'cross' ? '✕' : '▲'}</Text>;
  const r = 5;
  return <View pointerEvents="none" style={{ position: 'absolute',
    left: x - r, top: y - r, width: r * 2, height: r * 2,
    borderRadius: pt.shape === 'circle' ? r : pt.shape === 'diamond' ? 1.5 : 0,
    borderColor: color, borderWidth: 2,
    backgroundColor: pt.suspect ? 'transparent' : color,
    transform: pt.shape === 'diamond' ? [{ rotate: '45deg' }] : undefined }} />;
}

export default function Graph({ units, active }: { units: UnitSystem; active: boolean }) {
  const [points, setPoints] = useState<GraphPoint[]>([]);
  const [spo2, setSpo2] = useState<Spo2Entry[]>([]);
  const [checkins, setCheckins] = useState<Checkin[]>([]);
  const [width, setWidth] = useState(340);
  const [sel, setSel] = useState<number | null>(null); // index into visible
  // Shared persisted layer set (same keys as PWA) + remembered trip.
  const [layers, setLayers] = useState<Layers>(() => normalizeLayers(null));
  const [showPrior, setShowPrior] = useState(true);
  const show: Record<SeriesKey, boolean> = { ...layers, prior: showPrior };
  const [priorId, setPriorId] = useState<string | null>(null);
  const [window14, setWindow14] = useState(false);
  const [feelingMode, setFeelingMode] = useState<FeelingMode>('stacked');
  const [feelingCats, setFeelingCats] =
    useState<Record<string, boolean>>({});
  const today = localDateStr();

  const load = useCallback(async () => {
    try {
      const [savedLayers, savedTrip, savedMode, savedCats] = await Promise.all([
        getSetting('graphLayers'), getSetting('graphTripId'),
        getSetting('feelingMode'), getSetting('feelingCats')]);
      if (savedLayers) setLayers(normalizeLayers(JSON.parse(savedLayers)));
      if (savedTrip) setPriorId(savedTrip === 'none' ? null : savedTrip);
      if (savedMode === 'individual' || savedMode === 'stacked')
        setFeelingMode(savedMode);
      if (savedCats) setFeelingCats(JSON.parse(savedCats));
    } catch { /* defaults */ }
    await ensureSeedLeadville();
    const [planned, actual, readings, feels] = await Promise.all([
      listDays('planned'), listDays('actual'), listSpo2(5000),
      listCheckins(5000)]);
    const merged = mergePlannedActual(planned, actual);
    // Model computes over the Dec 1-10 home baseline too; display
    // starts at trip start (Dec 11), no pre-trip toggle (Mark, Dec 15).
    setPoints(displayPoints(
      buildGraphSeries(merged, today).points, SEED_TRIP.startDate));
    setSpo2(readings); setCheckins(feels);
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
    const range = altitudeAxisRange(vals); // min 0 unless negative data
    return { yMin: range.min, yMax: range.max };
  }, [visible, show, prior]);

  const padL = 44, padR = 76, padT = 22, padB = 48; // today label own row below date labels // no right axis: SpO2 own panel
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

  // Derived SA/CA/AA: smooth curve (quadratic midpoints, sampled),
  // NO nodes. Sleep/highpoint keep straight connectors + day nodes.
  const smoothLine = (get: (p: GraphPoint) => number | null, color: string,
    w = 2, opacity = 1) => {
    const els: React.ReactNode[] = [];
    let run: { x: number; y: number }[] = [];
    const flush = (key: string) => {
      if (run.length > 1) {
        const pts = [run[0]];
        for (let i = 1; i < run.length - 1; i++) {
          const a = pts[pts.length - 1], c = run[i];
          const b = { x: (run[i].x + run[i + 1].x) / 2,
            y: (run[i].y + run[i + 1].y) / 2 };
          for (let t = 0.125; t <= 1; t += 0.125) pts.push({
            x: (1 - t) ** 2 * a.x + 2 * (1 - t) * t * c.x + t ** 2 * b.x,
            y: (1 - t) ** 2 * a.y + 2 * (1 - t) * t * c.y + t ** 2 * b.y });
        }
        pts.push(run[run.length - 1]);
        for (let i = 1; i < pts.length; i++)
          els.push(<Segment key={`${key}-${i}`} x1={pts[i - 1].x} y1={pts[i - 1].y}
            x2={pts[i].x} y2={pts[i].y} color={color} width={w} opacity={opacity} />);
      }
      run = [];
    };
    visible.forEach((p, i) => { const v = get(p);
      if (v == null) flush(`sm${i}`); else run.push({ x: X(i), y: Y(v) }); });
    flush('sm-end');
    return els;
  };
  // Day-node geometry for tap querying (visible window indexes).
  const nodeGeom = dayNodes(visible, layers).map(n => ({
    ...n, x: X(visible.findIndex(p => p.index === n.index)), y: Y(n.valueFt),
    visibleIndex: visible.findIndex(p => p.index === n.index) }));

  // Feeling subplot geometry: same X/day axis as altitude chart, 1–5 y.
  const FH = 178, fPadT = 20, fPadB = 48, fPlotH = FH - fPadT - fPadB;
  const fY = (v: number) => fPadT + (1 - (v - 1) / 4) * fPlotH;
  const feeling = feelingSeries(checkins, visible.map(p => p.date),
    { mode: feelingMode, categories: feelingCats });
  const fX = (xIndex: number) => padL + (visible.length <= 1 ? plotW / 2
    : (xIndex / (visible.length - 1)) * plotW);
  const todayVis = todayAxisIndex(visible.map(p => p.date), today);
  // Blood-oxygen panel geometry: same X/day axis, own 70–100 axis.
  const OH = 166, oPadT = 20, oPadB = 48, oPlotH = OH - oPadT - oPadB;
  const blood = combinedBloodSeries(spo2, checkins, visible.map(p => p.date));
  const spo2Panel = { points: blood.spo2Points, range: blood.range };
  const watchPanel = { points: blood.watchPoints,
    hrvRange: blood.hrvRange, rhrRange: blood.hrRange };
  const wY = (v: number, r: { min: number; max: number }) =>
    oPadT + (1 - (v - r.min) / (r.max - r.min)) * oPlotH;
  const oY = (v: number) => oPadT + (1 - (v - spo2Panel.range.min)
    / (spo2Panel.range.max - spo2Panel.range.min)) * oPlotH;
  const hrY = (v: number) => wY(v, blood.hrRange);
  const hrvY = (v: number) => wY(v, blood.hrvRange);
  const legends = axisLegends(units, false);
  const MONTH_ABBR = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug',
    'Sep','Oct','Nov','Dec'];
  const todayLabel = todayVis >= 0 && visible[todayVis]?.date
    ? `${MONTH_ABBR[Number(visible[todayVis].date!.slice(5, 7)) - 1]} ` +
      `${Number(visible[todayVis].date!.slice(8, 10))}` : null;
  // X-axis date label; today's date is highlighted (accent pill) and
  // always shown, even when the adaptive label step would skip it.
  const axisLabels = (keyPrefix: string) => [
    ...divides.filter(d => d.label).map(d => ({ i: d.index, label: d.label as string })),
    ...(todayVis >= 0 && todayLabel && !divides[todayVis]?.label
      ? [{ i: todayVis, label: todayLabel }] : []),
  ].map(({ i, label }) => {
    const hl = i === todayVis;
    return (
      <View key={`${keyPrefix}${i}`} pointerEvents="none" style={{
        position: 'absolute',
        left: Math.min(Math.max(X(i) - 22, padL - 22), width - padR - 44),
        bottom: hl ? 2 : 20, width: 44, alignItems: 'center',
        ...(hl ? { backgroundColor: colors.accent, borderRadius: 6,
          paddingVertical: 1 } : {}) }}>
        <Text style={{ color: hl ? '#14202a' : colors.muted, fontSize: 10,
          fontWeight: hl ? '700' : '400' }}>{label}</Text>
      </View>
    );
  });
  const scrubFeeling = (e: GestureResponderEvent) => {
    setSel(nearestIndex((e.nativeEvent.locationX - padL) / plotW,
      visible.length));
  };

  const scrub = (e: GestureResponderEvent) => {
    const { locationX: x, locationY: y } = e.nativeEvent;
    const node = hitTestNode(nodeGeom, x, y, 30); // tap a node = query that day
    setSel(node ? node.visibleIndex
      : nearestIndex((x - padL) / plotW, visible.length));
  };
  const toggle = (k: SeriesKey) => {
    if (k === 'prior') { setShowPrior(v => !v); return; }
    setLayers(v => { const next = normalizeLayers({ ...v, [k]: !v[k as LayerKey] });
      setSetting('graphLayers', JSON.stringify(next)).catch(() => {}); return next; });
  };
  const selectTrip = (id: string | null) => { setPriorId(id);
    setSetting('graphTripId', id ?? 'none').catch(() => {}); };

  return (
    <ScrollView style={s.screen} contentContainerStyle={{ paddingBottom: 40 }}>
      <Text style={s.h1}>Current Trip</Text>
      <TripTitle active={active} />
      <Text style={s.muted}>
        <Text style={{ color: SERIES.sa.color, fontWeight: '700' }}>
          SA = altitude you can sleep at</Text>
        {' · '}
        <Text style={{ color: SERIES.ca.color, fontWeight: '700' }}>
          CA = altitude you can climb to</Text>
        {' — the thick curves. Recorded sleep &amp; highpoint, planned days; '}
        AA effective is secondary (thin/faded, on by default). ● sleep / ◆ highpoint nodes:
        filled = recorded, planned = outline only (no fill), half = assumed —
        tap a node to query that day. Past line heavier; future/projected
        line lighter grayscale. SA/CA/AA are smooth, no nodes. Drag to scrub.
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
        <Text style={{ position: 'absolute', left: 6, top: 4,
          color: colors.muted, fontSize: 10, fontWeight: '700' }}>
          {legends.left}
        </Text>
        {legends.right && (
          <Text style={{ position: 'absolute', right: 6, top: 4,
            color: SERIES.spo2.color, fontSize: 10, fontWeight: '700' }}>
            {legends.right}
          </Text>
        )}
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
        {divides.map(d => (
          <View key={`div${d.index}`} pointerEvents="none" style={{
            position: 'absolute', left: X(d.lineIndex), top: padT,
            height: plotH, width: d.kind === 'day' ? 1 : 1.5,
            backgroundColor: d.kind === 'today' ? colors.accent : '#ffffff',
            opacity: d.kind === 'today' ? 0.7 : d.kind === 'week' ? 0.28 : 0.1 }} />
        ))}
        <View pointerEvents="none" style={{ position: 'absolute', left: padL,
          right: padR, top: padT + plotH, height: 1,
          backgroundColor: colors.line, opacity: 0.8 }} />
        {divides.map(d => (
          <View key={`tick${d.index}`} pointerEvents="none" style={{
            position: 'absolute', left: X(d.tickIndex), top: padT + plotH,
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
              left: X(todayIdx), top: 0, bottom: padB, width: 2,
              backgroundColor: colors.accent, opacity: 0.9 }} />
            <Text style={{ position: 'absolute',
              left: X(todayIdx) + 4, top: padT + 2, color: colors.accent,
              fontSize: 10, fontWeight: '700' }}>
              today →
            </Text>
          </>
        )}
        {show.aa && smoothLine(p => (p.phase === 'past' ? p.aaEffectiveFt : null),
          SERIES.aa.color, 1.25, 0.45)}
        {show.aa && smoothLine(p => (p.phase === 'future' || p.isToday ? p.aaEffectiveFt : null),
          FUTURE_GRAY.aa, phaseLineStyle('future', 1.25).width, 0.35)}
        {show.sa && smoothLine(p => (p.phase === 'past' ? p.saFt : null),
          SERIES.sa.color, phaseLineStyle('past', 4.5).width, 1)}
        {show.sa && smoothLine(p => (p.phase === 'future' || p.isToday ? p.saFt : null),
          FUTURE_GRAY.sa, phaseLineStyle('future', 4.5).width,
          phaseLineStyle('future', 4.5).opacity)}
        {show.ca && smoothLine(p => (p.phase === 'past' ? p.caFt : null),
          SERIES.ca.color, phaseLineStyle('past', 4.5).width, 1)}
        {show.ca && smoothLine(p => (p.phase === 'future' || p.isToday ? p.caFt : null),
          FUTURE_GRAY.ca, phaseLineStyle('future', 4.5).width,
          phaseLineStyle('future', 4.5).opacity)}
        {show.planned && line(p => (p.phase === 'past' ? p.plannedMaxFt : null),
          '#3f6d8c', 1.5, 0.8)}
        {show.planned && line(
          p => (p.phase === 'future' || p.isToday ? p.plannedMaxFt : null),
          FUTURE_GRAY.planned, 1.25, 0.65)}
        {show.planned && line(p => (p.phase === 'past' ? p.plannedSleepFt : null),
          SERIES.planned.color, 2, 0.9)}
        {show.planned && line(
          p => (p.phase === 'future' || p.isToday ? p.plannedSleepFt : null),
          FUTURE_GRAY.planned, 1.5, 0.7)}
        {show.planned && show.sa && smoothLine(
          p => (p.phase === 'past' ? p.plannedSaFt : null),
          SERIES.sa.color, 1.5, 0.35)}
        {show.planned && show.sa && smoothLine(
          p => (p.phase === 'future' || p.isToday ? p.plannedSaFt : null),
          FUTURE_GRAY.sa, 1.25, 0.3)}
        {show.planned && show.ca && smoothLine(
          p => (p.phase === 'past' ? p.plannedCaFt : null),
          SERIES.ca.color, 1.5, 0.35)}
        {show.planned && show.ca && smoothLine(
          p => (p.phase === 'future' || p.isToday ? p.plannedCaFt : null),
          FUTURE_GRAY.ca, 1.25, 0.3)}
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
        {show.highpoint && line(p => p.actualMaxFt, SERIES.highpoint.color, 2.5, 1)}
        {show.sleep && line(p => p.actualSleepFt, SERIES.sleep.color, 3, 1)}
        {nodeGeom.map((n, i) => (
          <NodeMark key={`node${i}`} x={n.x} y={n.y} node={n}
            selected={n.visibleIndex === selIdx} />
        ))}
        {/* selection */}
        {selected && (<>
          <View pointerEvents="none" style={{ position: 'absolute',
            left: X(selIdx), top: 0, bottom: padB, width: 2,
            backgroundColor: '#ffffff', opacity: 0.9 }} />
          <View pointerEvents="none" style={{ position: 'absolute',
            left: Math.min(Math.max(X(selIdx) - 28, padL - 28), width - padR - 56),
            top: 0, width: 56, alignItems: 'center',
            backgroundColor: '#ffffff', borderRadius: 999, paddingVertical: 3 }}>
            <Text style={{ color: '#101418', fontSize: 11, fontWeight: '700' }}>
              {selected.date ? selected.date.slice(5) : `Day ${selIdx + 1}`}
            </Text>
          </View>
        </>)}
        {axisLabels('x')}
      </View>

      {show.symptoms && (
        <>
          <Text style={s.h2}>Feeling by category — same day axis, 1 best → 5 worst</Text>
          <View style={s.row}>
            <Chip label="Stacked areas" active={feelingMode === 'stacked'}
              onPress={() => { setFeelingMode('stacked');
                setSetting('feelingMode', 'stacked').catch(() => {}); }} />
            <Chip label="Individual lines" active={feelingMode === 'individual'}
              onPress={() => { setFeelingMode('individual');
                setSetting('feelingMode', 'individual').catch(() => {}); }} />
          </View>
          <View style={s.row}>
            {FEELING_CATEGORIES.map(c => (
              <LegendChip key={c.key} label={c.label}
                swatch={{ color: c.color, width: 2, dash: [], alpha: 0.8, marker: 'area' }}
                active={feelingCats[c.key] !== false}
                onPress={() => setFeelingCats(v => {
                  const next = { ...v, [c.key]: v[c.key] === false };
                  setSetting('feelingCats', JSON.stringify(next)).catch(() => {});
                  return next; })} />
            ))}
          </View>
          <View
            onStartShouldSetResponder={() => true}
            onMoveShouldSetResponder={() => true}
            onResponderGrant={scrubFeeling}
            onResponderMove={scrubFeeling}
            style={{ height: FH, marginTop: 8, backgroundColor: '#0e2436',
              borderRadius: 12, borderColor: colors.line, borderWidth: 1,
              overflow: 'hidden' }}>
            <Text style={{ position: 'absolute', left: 6, top: 4,
              color: colors.muted, fontSize: 10, fontWeight: '700' }}>
              Feeling (1 best – 5 worst)
            </Text>
            {todayVis >= 0 && (
              <View pointerEvents="none" style={{ position: 'absolute',
                left: X(todayVis), top: 0, bottom: fPadB, width: 2,
                backgroundColor: colors.accent, opacity: 0.9 }} />
            )}
            {[1, 2, 3, 4, 5].map(v => (
              <React.Fragment key={v}>
                <View pointerEvents="none" style={{ position: 'absolute',
                  left: padL, right: padR, top: fY(v), height: 1,
                  backgroundColor: colors.line, opacity: 0.55 }} />
                <Text style={{ position: 'absolute', left: 2, top: fY(v) - 7,
                  width: padL - 6, textAlign: 'right',
                  color: colors.muted, fontSize: 10 }}>{v}</Text>
              </React.Fragment>
            ))}
            {divides.map(d => (
              <View key={`fdiv${d.index}`} pointerEvents="none" style={{
                position: 'absolute', left: X(d.lineIndex), top: fPadT,
                height: fPlotH, width: d.kind === 'day' ? 1 : 1.5,
                backgroundColor: d.kind === 'today' ? colors.accent : '#ffffff',
                opacity: d.kind === 'today' ? 0.7 : d.kind === 'week' ? 0.28 : 0.1 }} />
            ))}
            <View pointerEvents="none" style={{ position: 'absolute', left: padL,
              right: padR, top: fPadT + fPlotH, height: 1,
              backgroundColor: colors.line, opacity: 0.8 }} />
            {divides.map(d => (
              <View key={`ftick${d.index}`} pointerEvents="none" style={{
                position: 'absolute', left: X(d.tickIndex), top: fPadT + fPlotH,
                width: 1, height: d.major ? 8 : 4,
                backgroundColor: colors.muted, opacity: d.major ? 0.9 : 0.5 }} />
            ))}
            {feelingMode === 'stacked' ? (
              <>
                {feeling.points.map((pt, i) => pt.stack.map(band =>
                  band.top > band.base ? (
                    <View key={`fs${i}-${band.key}`} pointerEvents="none" style={{
                      position: 'absolute',
                      left: fX(pt.xIndex) - Math.max(3, plotW / Math.max(visible.length, 1) / 2),
                      top: fY(band.top),
                      width: Math.max(6, plotW / Math.max(visible.length, 1)),
                      height: Math.max(1, fY(band.base) - fY(band.top)),
                      backgroundColor: band.color, opacity: 0.8 }} />
                  ) : null))}
                {feeling.points.map((pt, i, a) => i === 0
                  || pt.xIndex - a[i - 1].xIndex > 1.5 ? null : (
                    <Segment key={`ftop${i}`} x1={fX(a[i - 1].xIndex)}
                      y1={fY(a[i - 1].stackTop)} x2={fX(pt.xIndex)}
                      y2={fY(pt.stackTop)} color="#ffffff" width={1.5} opacity={0.9} />))}
              </>
            ) : feeling.categories.map(cat => (
              <React.Fragment key={cat.key}>
                {feeling.points.map((pt, i, a) => {
                  const v = pt.values[cat.key];
                  const pv = i ? a[i - 1].values[cat.key] : null;
                  return v != null && pv != null
                    && pt.xIndex - a[i - 1].xIndex <= 1.5 ? (
                      <Segment key={`fl${cat.key}${i}`}
                        x1={fX(a[i - 1].xIndex)} y1={fY(pv)}
                        x2={fX(pt.xIndex)} y2={fY(v)}
                        color={cat.color} width={2} />) : null;
                })}
                {feeling.points.map((pt, i) => pt.values[cat.key] != null ? (
                  <Dot key={`fd${cat.key}${i}`} x={fX(pt.xIndex)}
                    y={fY(pt.values[cat.key] as number)} color={cat.color} r={3} />
                ) : null)}
              </React.Fragment>
            ))}
            {feeling.points.length === 0 && (
              <Text style={{ position: 'absolute', left: padL + 8,
                top: fPadT + fPlotH / 2 - 8, color: colors.muted, fontSize: 12 }}>
                No feeling check-ins in this range yet.
              </Text>
            )}
            {selected && (
              <View pointerEvents="none" style={{ position: 'absolute',
                left: X(selIdx), top: 0, bottom: fPadB, width: 1.5,
                backgroundColor: '#ffffff', opacity: 0.75 }} />
            )}
            {axisLabels('fx')}
          </View>
          <Text style={s.muted}>
            Stacked bands normalized: stack top stays on the 1–5 axis
            (≈ composite). Tap/drag here or on altitude nodes — same day.
          </Text>
        </>
      )}


      {(show.spo2 || show.watch) && (
        <>
          <Text style={s.h2}>Blood oxygen / HR / HRV — same day axis</Text>
          <Text style={s.muted}>
            SpO2 % left ({spo2Panel.range.label}), filled = PI ≥ 3%,
            red ✕ = PI &lt; 3% suspect · ● pulse HR / ■ resting HR bpm
            (right) · ◆ HRV ms (far right). Tap a day to query.
          </Text>
          <View
            onStartShouldSetResponder={() => true}
            onMoveShouldSetResponder={() => true}
            onResponderGrant={scrubFeeling}
            onResponderMove={scrubFeeling}
            style={{ height: OH, marginTop: 8, backgroundColor: '#0e2436',
              borderRadius: 12, borderColor: colors.line, borderWidth: 1,
              overflow: 'hidden' }}>
            {show.spo2 && (
              <Text style={{ position: 'absolute', left: 6, top: 4,
                color: SERIES.spo2.color, fontSize: 10, fontWeight: '700' }}>
                SpO2 % ({spo2Panel.range.min}–100)
              </Text>)}
            {show.watch && (<>
              <Text style={{ position: 'absolute', left: width - padR + 4, top: 4,
                color: '#e80', fontSize: 10, fontWeight: '700' }}>HR bpm</Text>
              <Text style={{ position: 'absolute', left: width - padR + 40, top: 4,
                color: SERIES.watch.color, fontSize: 10, fontWeight: '700' }}>HRV ms</Text>
            </>)}
            {todayVis >= 0 && (
              <View pointerEvents="none" style={{ position: 'absolute',
                left: X(todayVis), top: 0, bottom: oPadB, width: 2,
                backgroundColor: colors.accent, opacity: 0.9 }} />
            )}
            {spo2Panel.range.ticks.map(v => (
              <React.Fragment key={v}>
                <View pointerEvents="none" style={{ position: 'absolute',
                  left: padL, right: padR, top: oY(v), height: 1,
                  backgroundColor: colors.line, opacity: 0.55 }} />
                {show.spo2 && (
                  <Text style={{ position: 'absolute', left: 2, top: oY(v) - 7,
                    width: padL - 6, textAlign: 'right',
                    color: SERIES.spo2.color, fontSize: 10 }}>{v}%</Text>)}
              </React.Fragment>
            ))}
            {show.watch && [0, 1, 2, 3, 4].map(i => {
              const hv = blood.hrRange.min
                + (blood.hrRange.max - blood.hrRange.min) * i / 4;
              const vv = blood.hrvRange.min
                + (blood.hrvRange.max - blood.hrvRange.min) * i / 4;
              return (
                <React.Fragment key={`rax${i}`}>
                  <Text style={{ position: 'absolute', left: width - padR + 6,
                    top: hrY(hv) - 7, color: '#e80', fontSize: 10 }}>
                    {Math.round(hv)}</Text>
                  <Text style={{ position: 'absolute', left: width - padR + 42,
                    top: hrvY(vv) - 7, color: SERIES.watch.color, fontSize: 10 }}>
                    {Math.round(vv)}</Text>
                </React.Fragment>);
            })}
            {divides.map(d => (
              <View key={`odiv${d.index}`} pointerEvents="none" style={{
                position: 'absolute', left: X(d.lineIndex), top: oPadT,
                height: oPlotH, width: d.kind === 'day' ? 1 : 1.5,
                backgroundColor: d.kind === 'today' ? colors.accent : '#ffffff',
                opacity: d.kind === 'today' ? 0.7 : d.kind === 'week' ? 0.28 : 0.1 }} />
            ))}
            <View pointerEvents="none" style={{ position: 'absolute', left: padL,
              right: padR, top: oPadT + oPlotH, height: 1,
              backgroundColor: colors.line, opacity: 0.8 }} />
            {divides.map(d => (
              <View key={`otick${d.index}`} pointerEvents="none" style={{
                position: 'absolute', left: X(d.tickIndex), top: oPadT + oPlotH,
                width: 1, height: d.major ? 8 : 4,
                backgroundColor: colors.muted, opacity: d.major ? 0.9 : 0.5 }} />
            ))}
            {show.spo2 && spo2Panel.points.map((pt, i, a) => i === 0
              || pt.xIndex - a[i - 1].xIndex > 3 ? null : (
                <Segment key={`oline${i}`} x1={fX(a[i - 1].xIndex)}
                  y1={oY(a[i - 1].spo2)} x2={fX(pt.xIndex)} y2={oY(pt.spo2)}
                  color={SERIES.spo2.color} width={2} opacity={0.75} />))}
            {show.spo2 && spo2Panel.points.map((pt, i) => (
              <Spo2Mark key={`opt${i}`} pt={pt} x={fX(pt.xIndex)} y={oY(pt.spo2)} />
            ))}
            {show.watch && spo2Panel.points.filter(pt => pt.hr != null)
              .map((pt, i, a) => i === 0
                || pt.xIndex - a[i - 1].xIndex > 3 ? null : (
                  <Segment key={`hrline${i}`} x1={fX(a[i - 1].xIndex)}
                    y1={hrY(a[i - 1].hr as number)} x2={fX(pt.xIndex)}
                    y2={hrY(pt.hr as number)}
                    color="#e80" width={2} opacity={0.85} />))}
            {show.watch && spo2Panel.points.filter(pt => pt.hr != null)
              .map((pt, i) => (
                <View key={`hrpt${i}`} pointerEvents="none" style={{
                  position: 'absolute', left: fX(pt.xIndex) - 4,
                  top: hrY(pt.hr as number) - 4, width: 8, height: 8,
                  borderRadius: 4, backgroundColor: '#e80' }} />))}
            {show.watch && watchPanel.points.map((pt, i, a) => i === 0
              || pt.overnightRestingHrBpm == null
              || a[i - 1].overnightRestingHrBpm == null
              || pt.index - a[i - 1].index > 3 ? null : (
                <Segment key={`wrline${i}`} x1={X(a[i - 1].index)}
                  y1={hrY(a[i - 1].overnightRestingHrBpm as number)}
                  x2={X(pt.index)}
                  y2={hrY(pt.overnightRestingHrBpm)}
                  color="#e80" width={2} opacity={0.6} />))}
            {show.watch && watchPanel.points.map((pt, i, a) => i === 0
              || pt.overnightHrvMs == null || a[i - 1].overnightHrvMs == null
              || pt.index - a[i - 1].index > 3 ? null : (
                <Segment key={`whline${i}`} x1={X(a[i - 1].index)}
                  y1={hrvY(a[i - 1].overnightHrvMs as number)}
                  x2={X(pt.index)} y2={hrvY(pt.overnightHrvMs)}
                  color={SERIES.watch.color} width={2} opacity={0.85} />))}
            {show.watch && watchPanel.points.map((pt, i) => (
              <React.Fragment key={`wpt${i}`}>
                {pt.overnightRestingHrBpm != null && (
                  <View pointerEvents="none" style={{ position: 'absolute',
                    left: X(pt.index) - 4,
                    top: hrY(pt.overnightRestingHrBpm) - 4,
                    width: 8, height: 8, backgroundColor: '#e80' }} />)}
                {pt.overnightHrvMs != null && (
                  <View pointerEvents="none" style={{ position: 'absolute',
                    left: X(pt.index) - 5,
                    top: hrvY(pt.overnightHrvMs) - 5,
                    width: 10, height: 10,
                    backgroundColor: SERIES.watch.color,
                    transform: [{ rotate: '45deg' }] }} />)}
              </React.Fragment>
            ))}
            {spo2Panel.points.length === 0 && watchPanel.points.length === 0 && (
              <Text style={{ position: 'absolute', left: padL + 8,
                top: oPadT + oPlotH / 2 - 8, color: colors.muted, fontSize: 12 }}>
                No SpO2 / HR / HRV readings in this range yet.
              </Text>
            )}
            {selected && (
              <View pointerEvents="none" style={{ position: 'absolute',
                left: X(selIdx), top: 0, bottom: oPadB, width: 1.5,
                backgroundColor: '#ffffff', opacity: 0.75 }} />
            )}
            {axisLabels('ox')}
          </View>
          {(() => {
            const dayPts = [
              ...(show.spo2 ? spo2Panel.points.filter(p2 => p2.index === selIdx) : []),
              ...(show.watch ? spo2Panel.points.filter(p2 => p2.index === selIdx && p2.hr != null)
                .map(p2 => ({ ...p2, kind: 'pulse-hr' as const })) : []),
              ...(show.watch ? watchPanel.points.filter(p2 => p2.index === selIdx)
                .flatMap(p2 => [
                  ...(p2.overnightRestingHrBpm != null
                    ? [{ ...p2, kind: 'resting-hr' as const }] : []),
                  ...(p2.overnightHrvMs != null
                    ? [{ ...p2, kind: 'hrv' as const }] : []),
                ]) : []),
            ];
            return dayPts.length ? (
              <Text style={s.muted}>
                {dayPts.map(pt => bloodPointDetail(pt).lines.join(' · ')).join('\n')}
              </Text>) : null;
          })()}
        </>
      )}

      <View style={[s.row, { marginTop: 10 }]}>
        {([...LAYERS.map(l => l.key), 'prior'] as SeriesKey[])
          .filter(k => k !== 'prior' || priorId)
          .map(k => (
            <LegendChip key={k} label={SERIES[k].label}
              active={show[k]} onPress={() => toggle(k)}
              swatch={k === 'prior'
                ? { color: SERIES.prior.color, width: 2, dash: [], alpha: 0.65, marker: null }
                : LAYER_SWATCHES[k]} />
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
