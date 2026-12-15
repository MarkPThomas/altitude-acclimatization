import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { localDateStr } from '../core/checkins.ts';
import { mergePlannedActual, modelForDays, type MergedDay } from '../core/trips.ts';
import { daytimeMaxCeiling, nextSleepCeiling } from '../core/model.ts';
import { formatAltitudeFt, formatAltitudePairFt, type UnitSystem } from '../core/units.ts';
import { listDays } from '../db.ts';
import { PRIOR_TRIPS } from '../seedPriorTrips.ts';
import { Chip, Note, colors, s } from '../ui.tsx';
import TripTitle from './TripTitle.tsx';

export default function Trips({ units, active }: { units: UnitSystem; active: boolean }) {
  const [rows, setRows] = useState<MergedDay[]>([]);
  const today = localDateStr();

  const load = useCallback(async () => {
    const [planned, actual] = await Promise.all([listDays('planned'), listDays('actual')]);
    setRows(mergePlannedActual(planned, actual));
  }, []);
  useEffect(() => { if (active) load().catch(() => {}); }, [active, load]);

  const model = modelForDays(rows);
  const modelByDate = new Map(model.map(r => [r.date, r]));
  // Latest model row up to today (or overall last) drives the guidance card.
  const upToToday = model.filter(r => (r.date ?? '') <= today);
  const latest = upToToday[upToToday.length - 1] ?? model[model.length - 1];
  const maxScale = Math.max(10000, ...rows.map(r => r.plannedMaxFt ?? r.maxFt ?? 0));
  const actualCount = rows.filter(r => r.hasActual).length;

  return (
    <ScrollView style={s.screen} contentContainerStyle={{ paddingBottom: 40 }}>
      <Text style={s.h1}>Trip Viewer</Text>
      <TripTitle active={active} />
      <Text style={s.muted}>Current trip · {actualCount} actual days logged of {rows.length} planned days. Edit the plan in Trip Builder; chart it in Current Trip.</Text>

      {latest && (
        <View style={[s.card, { marginTop: 14 }]}>
          <Text style={s.body}>
            Model as of {latest.date} ({latest.label}): AA effective{' '}
            {formatAltitudeFt(latest.aaEffectiveFt, units)} · sleep allowance{' '}
            {formatAltitudeFt(latest.saFt, units)} · climb allowance{' '}
            {formatAltitudeFt(latest.caFt, units)}
          </Text>
          <Note>
            Guidance (standard): next sleep ≤ {formatAltitudeFt(nextSleepCeiling(latest.sleepFt), units)},
            daytime max ≤ {formatAltitudeFt(daytimeMaxCeiling(latest.aaEffectiveFt), units)}.
            Model runs on actual days where logged, planned elsewhere. It is a planning
            aid, not a safety verdict — symptoms win.
          </Note>
        </View>
      )}

      <Text style={s.h2}>Planned vs actual (sleep / max)</Text>
      {rows.map(r => {
        const m = r.date ? modelByDate.get(r.date) : undefined;
        const plannedW = Math.max(2, ((r.plannedMaxFt ?? 0) / maxScale) * 100);
        const actualW = r.actualMaxFt != null
          ? Math.max(2, (r.actualMaxFt / maxScale) * 100) : 0;
        return (
          <View key={r.key} style={[s.card,
            r.date === today ? { borderColor: colors.accent, borderWidth: 1 } : null]}>
            <Text style={s.body}>
              {r.date}{r.date === today ? ' · today' : ''} — {r.label || '—'}
            </Text>
            <Text style={s.muted}>
              planned {formatAltitudePairFt(r.plannedSleepFt, r.plannedMaxFt, units)}
              {r.hasActual
                ? ` · actual ${formatAltitudePairFt(r.actualSleepFt, r.actualMaxFt, units)} (${r.source})`
                : ' · no actual yet'}
              {m ? ` · AA ${formatAltitudeFt(m.aaEffectiveFt, units)}` : ''}
            </Text>
            <View style={{ marginTop: 8, gap: 4 }}>
              <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.line,
                width: `${plannedW}%` }} />
              {actualW > 0 && (
                <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.accent,
                  width: `${actualW}%` }} />
              )}
            </View>
          </View>
        );
      })}
      <Text style={s.h2}>Prior trips (browse)</Text>
      <View style={s.row}>
        {PRIOR_TRIPS.map(t => (
          <Chip key={t.id} label={`${t.name.replace(/ \(workbook.*\)/, '')} · ${t.days.length} days`} />
        ))}
      </View>
      <Note>Read-only here; overlay a prior trip's SA/CA on the Current
        Trip chart via “Selected trip against the model”.</Note>
      <Note>Bars: grey = planned max, orange = actual max (phone track / manual).
        Actual days come from Track → "Derive + save", so no Garmin transcription.</Note>
    </ScrollView>
  );
}
