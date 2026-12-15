import React, { useCallback, useEffect, useState } from 'react';
import { Alert, ScrollView, Text, TextInput, View } from 'react-native';
import {
  CONTEXTS, itemsForContext, localDateStr, normalizeCheckin, scoreCheckin,
  suggestedContext, dueCheckins, type Answers, type Checkin, type CheckinContext,
} from '../core/checkins.ts';
import { piQuality } from '../core/model.ts';
import { formatAltitudeFt, type UnitSystem } from '../core/units.ts';
import { latestTrackPoint, listCheckins, listDays, listSpo2, saveCheckin, saveSpo2, type Spo2Entry } from '../db.ts';
import { altitudeForDate } from '../core/checkins.ts';
import { Btn, Chip, Note, colors, s } from '../ui.tsx';

export default function Today({ units, active }: { units: UnitSystem; active: boolean }) {
  const today = localDateStr();
  const [context, setContext] = useState<CheckinContext>('morning');
  const [answers, setAnswers] = useState<Answers>({});
  const [note, setNote] = useState('');
  const [checkins, setCheckins] = useState<Checkin[]>([]);
  const [spo2List, setSpo2List] = useState<Spo2Entry[]>([]);
  const [altFt, setAltFt] = useState<number | null>(null);
  const [altSource, setAltSource] = useState('');
  const [f, setF] = useState({ spo2: '', pi: '', hr: '', note: '' });

  const load = useCallback(async () => {
    const [cs, es, days, latest] = await Promise.all([
      listCheckins(60), listSpo2(20), listDays(), latestTrackPoint()]);
    setCheckins(cs); setSpo2List(es);
    const fromDay = altitudeForDate(days, today);
    const trackAltFt = latest?.baroAltM ?? latest?.gpsAltM;
    if (trackAltFt != null && Date.now() - latest!.ts < 6 * 3600e3) {
      setAltFt(Math.round(trackAltFt / 0.3048)); setAltSource('phone track (recent)');
    } else { setAltFt(fromDay.altitudeFt); setAltSource(fromDay.altitudeSource); }
    const suggested = suggestedContext({ checkins: cs });
    setContext(suggested);
    const existing = cs.find(c => c.date === today && c.context === suggested);
    setAnswers(existing?.answers ?? {}); setNote(existing?.note ?? '');
  }, [today]);
  useEffect(() => { if (active) load().catch(e => Alert.alert('Load failed', String(e))); }, [active, load]);

  const pickContext = (c: CheckinContext) => {
    setContext(c);
    const existing = checkins.find(x => x.date === today && x.context === c);
    setAnswers(existing?.answers ?? {}); setNote(existing?.note ?? '');
  };
  const score = scoreCheckin(answers, context);
  const due = dueCheckins({ checkins });

  const save = async () => {
    if (!score.answered) { Alert.alert('Nothing answered', 'Tap at least one 1–5 item.'); return; }
    await saveCheckin(normalizeCheckin({
      date: today, context, answers, note,
      altitudeFt: altFt, altitudeSource: altSource,
    }));
    Alert.alert('Saved', `${context} check-in, composite ${score.composite?.toFixed(1)} / 5`);
    load();
  };
  const saveReading = async () => {
    const spo2 = Number(f.spo2), pi = f.pi === '' ? null : Number(f.pi);
    if (!f.spo2 || Number.isNaN(spo2) || spo2 < 30 || spo2 > 100) {
      Alert.alert('SpO2?', 'Enter a SpO2 between 30 and 100.'); return;
    }
    await saveSpo2({
      timestamp: new Date().toISOString(), spo2, pi,
      hr: f.hr === '' ? null : Number(f.hr), context,
      altitudeFt: altFt, note: f.note,
    });
    setF({ spo2: '', pi: '', hr: '', note: '' });
    load();
  };

  return (
    <ScrollView style={s.screen} contentContainerStyle={{ paddingBottom: 40 }}>
      <Text style={s.h1}>Today · {today}</Text>
      <Text style={s.muted}>
        Altitude {formatAltitudeFt(altFt, units)}{altSource ? ` (${altSource})` : ''}
      </Text>
      <View style={[s.row, { marginTop: 10 }]}>
        {due.map(d => (
          <Chip key={d.context} active={context === d.context}
            label={`${d.context} ${d.promptTime} · ${d.status}`}
            onPress={() => pickContext(d.context)} />
        ))}
      </View>

      <Text style={s.h2}>{context} check-in (1 = best, 5 = worst)</Text>
      {itemsForContext(context).map(item => (
        <View key={item.key} style={s.card}>
          <Text style={s.body}>{item.label}
            {answers[item.key] ? <Text style={{ color: colors.muted }}>
              {'  — '}{item.scale[answers[item.key] - 1]}</Text> : null}
          </Text>
          <View style={[s.row, { marginTop: 8 }]}>
            {[1, 2, 3, 4, 5].map(v => (
              <Chip key={v} label={String(v)} active={answers[item.key] === v}
                onPress={() => setAnswers(a => ({ ...a, [item.key]: v }))} />
            ))}
          </View>
        </View>
      ))}
      <TextInput style={[s.input, { marginBottom: 10 }]} placeholder="Note (optional)"
        placeholderTextColor={colors.muted} value={note} onChangeText={setNote} />
      <View style={s.row}>
        <Btn primary label="Save check-in" onPress={save} />
        <Text style={s.body}>
          {score.composite != null
            ? `Composite ${score.composite.toFixed(1)}/5 (${score.answered}/${score.total} answered)`
            : 'No answers yet'}
        </Text>
      </View>

      <Text style={s.h2}>SpO2 / PI / HR</Text>
      <View style={s.card}>
        <View style={s.row}>
          <TextInput style={s.input} placeholder="SpO2 %" keyboardType="numeric"
            placeholderTextColor={colors.muted} value={f.spo2}
            onChangeText={v => setF({ ...f, spo2: v })} />
          <TextInput style={s.input} placeholder="PI %" keyboardType="decimal-pad"
            placeholderTextColor={colors.muted} value={f.pi}
            onChangeText={v => setF({ ...f, pi: v })} />
          <TextInput style={s.input} placeholder="HR" keyboardType="numeric"
            placeholderTextColor={colors.muted} value={f.hr}
            onChangeText={v => setF({ ...f, hr: v })} />
        </View>
        {f.pi !== '' && piQuality(Number(f.pi)) === 'suspect' && (
          <Note>PI under 3% — reading is suspect (low perfusion underreads SpO2).
            Warm the hand, settle, re-measure before trusting it.</Note>
        )}
        <TextInput style={[s.input, { marginTop: 10 }]} placeholder="Note (warm hand, just woke, post-hike…)"
          placeholderTextColor={colors.muted} value={f.note}
          onChangeText={v => setF({ ...f, note: v })} />
        <View style={{ marginTop: 10 }}>
          <Btn primary label={`Save reading (${context})`} onPress={saveReading} />
        </View>
      </View>
      {spo2List.slice(0, 8).map(e => (
        <Text key={e.id} style={s.muted}>
          {e.timestamp.slice(0, 16).replace('T', ' ')} · SpO2 {e.spo2}%
          {e.pi != null ? ` · PI ${e.pi}%${piQuality(e.pi) === 'suspect' ? ' (suspect)' : ''}` : ''}
          {e.hr != null ? ` · HR ${e.hr}` : ''} · {e.context}
          {e.altitudeFt != null ? ` · ${formatAltitudeFt(e.altitudeFt, units)}` : ''}
          {e.note ? ` · ${e.note}` : ''}
        </Text>
      ))}
      <Note>Check-ins and readings save on-device (SQLite), offline. Export from Settings.</Note>
    </ScrollView>
  );
}
