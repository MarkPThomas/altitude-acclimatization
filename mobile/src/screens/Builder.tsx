// Trip Builder (Mark, Dec 15 layout): edit/add planned days' sleep/max
// altitudes (and label), persisted in the days table (kind 'planned').
// Editing the plan never touches recorded actuals; past model still runs
// on actuals where logged. Inputs use the display unit, storage is feet.
import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, Text, TextInput, View } from 'react-native';
import { localDateStr } from '../core/checkins.ts';
import {
  buildPlannedDay, nextDateStr, plannedDayConflict, type TripDay,
} from '../core/trips.ts';
import {
  altitudeInputToFt, formatAltitudePairFt, ftToAltitudeInput,
  unitLabels, type UnitSystem,
} from '../core/units.ts';
import { listDays, savePlannedDay } from '../db.ts';
import { SEED_TRIP } from '../seedPlanned.ts';
import { Btn, Note, colors, s } from '../ui.tsx';
import TripTitle from './TripTitle.tsx';

interface Draft { label: string; sleep: string; max: string }
const draftOf = (d: TripDay, units: UnitSystem): Draft => ({
  label: d.label || '',
  sleep: String(ftToAltitudeInput(d.sleepFt, units)),
  max: String(ftToAltitudeInput(d.maxFt, units)),
});

export default function Builder({ units, active }: {
  units: UnitSystem; active: boolean;
}) {
  const [planned, setPlanned] = useState<TripDay[]>([]);
  const [actualByDate, setActualByDate] = useState<Map<string, TripDay>>(new Map());
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [add, setAdd] = useState({ date: '', label: '', sleep: '', max: '' });
  const [msg, setMsg] = useState('');
  const today = localDateStr();
  const unit = unitLabels(units).altitude;

  const load = useCallback(async () => {
    const [p, a] = await Promise.all([listDays('planned'), listDays('actual')]);
    setPlanned(p);
    setActualByDate(new Map(a.filter(d => d.date).map(d => [d.date as string, d])));
    setDrafts(Object.fromEntries(p.map(d => [d.id, draftOf(d, units)])));
    setAdd(v => v.date ? v : { ...v,
      date: p.length ? nextDateStr(p[p.length - 1].date as string) : today });
  }, [units, today]);
  useEffect(() => { if (active) load().catch(() => {}); }, [active, load]);

  const saveRow = async (day: TripDay) => {
    const d = drafts[day.id];
    if (!d) return;
    const r = buildPlannedDay({
      date: day.date as string, label: d.label,
      sleepFt: altitudeInputToFt(d.sleep.trim(), units),
      maxFt: altitudeInputToFt(d.max.trim(), units),
    }, day, SEED_TRIP.id);
    if (!r.ok) { setMsg(`${day.date}: ${r.error}`); return; }
    await savePlannedDay(r.day);
    setMsg(`Saved planned ${day.date} — sleep/max ` +
      `${formatAltitudePairFt(r.day.sleepFt, r.day.maxFt, units)}.`);
    await load();
  };

  const addDay = async () => {
    const conflict = plannedDayConflict(planned, add.date.trim());
    if (conflict) {
      setMsg(`${add.date} already has a planned day — edit it below instead.`);
      return;
    }
    const r = buildPlannedDay({
      date: add.date.trim(), label: add.label,
      sleepFt: altitudeInputToFt(add.sleep.trim(), units),
      maxFt: altitudeInputToFt(add.max.trim(), units),
    }, null, SEED_TRIP.id);
    if (!r.ok) { setMsg(r.error); return; }
    await savePlannedDay(r.day);
    setMsg(`Added planned ${r.day.date} — sleep/max ` +
      `${formatAltitudePairFt(r.day.sleepFt, r.day.maxFt, units)}.`);
    setAdd({ date: nextDateStr(r.day.date as string), label: '', sleep: '', max: '' });
    await load();
  };

  const field = (label: string, value: string,
    onChange: (v: string) => void, numeric = true) => (
    <View style={{ flex: 1 }}>
      <Text style={s.muted}>{label}</Text>
      <TextInput style={[s.input, { minWidth: 0 }]} value={value}
        onChangeText={onChange} placeholderTextColor={colors.muted}
        keyboardType={numeric ? 'numeric' : 'default'} />
    </View>
  );

  return (
    <ScrollView style={s.screen} contentContainerStyle={{ paddingBottom: 40 }}>
      <Text style={s.h1}>Trip Builder</Text>
      <TripTitle active={active} />
      <Text style={s.muted}>
        Edit planned sleep/max altitudes ({unit}) or add a planned day.
        Saved to the on-device days table; recorded actuals are untouched,
        and the Current Trip projection re-runs on the edited plan.
      </Text>
      {msg ? <Text style={[s.body, { marginTop: 10 }]}>{msg}</Text> : null}

      <Text style={s.h2}>Add planned day</Text>
      <View style={s.card}>
        <View style={[s.row, { alignItems: 'flex-start' }]}>
          {field('Date (YYYY-MM-DD)', add.date, v => setAdd({ ...add, date: v }), false)}
          {field('Label', add.label, v => setAdd({ ...add, label: v }), false)}
        </View>
        <View style={[s.row, { alignItems: 'flex-start', marginTop: 8 }]}>
          {field(`Sleep (${unit})`, add.sleep, v => setAdd({ ...add, sleep: v }))}
          {field(`Max (${unit})`, add.max, v => setAdd({ ...add, max: v }))}
        </View>
        <View style={{ marginTop: 10 }}>
          <Btn label="Add planned day" primary onPress={addDay} />
        </View>
      </View>

      <Text style={s.h2}>Planned days ({planned.length})</Text>
      {planned.map(day => {
        const d = drafts[day.id] ?? draftOf(day, units);
        const actual = day.date ? actualByDate.get(day.date) : undefined;
        const orig = draftOf(day, units);
        const dirty = d.label !== orig.label
          || d.sleep.trim() !== orig.sleep || d.max.trim() !== orig.max;
        return (
          <View key={day.id} style={[s.card,
            day.date === today ? { borderColor: colors.accent, borderWidth: 1 } : null]}>
            <Text style={s.body}>
              {day.date}{day.date === today ? ' · today' : ''}
              {day.source === 'builder' ? ' · edited in Builder' : ''}
            </Text>
            {actual && (
              <Text style={s.muted}>
                actual logged {formatAltitudePairFt(actual.sleepFt, actual.maxFt, units)}
                {' '}— plan edits don’t change it
              </Text>
            )}
            <View style={{ marginTop: 8 }}>
              {field('Label', d.label,
                v => setDrafts(m => ({ ...m, [day.id]: { ...d, label: v } })), false)}
            </View>
            <View style={[s.row, { alignItems: 'flex-start', marginTop: 8 }]}>
              {field(`Sleep (${unit})`, d.sleep,
                v => setDrafts(m => ({ ...m, [day.id]: { ...d, sleep: v } })))}
              {field(`Max (${unit})`, d.max,
                v => setDrafts(m => ({ ...m, [day.id]: { ...d, max: v } })))}
            </View>
            <View style={{ marginTop: 10 }}>
              <Btn label={dirty ? 'Save planned day' : 'Saved'}
                primary={dirty} disabled={!dirty} onPress={() => saveRow(day)} />
            </View>
          </View>
        );
      })}
      <Note>Blank sleep = no model input that day (skipped). Max below
        sleep is rejected. No delete here — clearing sleep/max blanks the
        day’s altitudes without removing the date.</Note>
    </ScrollView>
  );
}
