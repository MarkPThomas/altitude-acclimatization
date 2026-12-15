import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, ScrollView, Text, TextInput, View } from 'react-native';
import {
  itemsForContext, localDateStr, normalizeCheckin, scoreCheckin,
  suggestedContext, dueCheckins, type Answers, type Checkin,
  type CheckinContext, type SnapshotRecord,
} from '../core/checkins.ts';
import { piQuality } from '../core/model.ts';
import { formatAltitudeFt, type UnitSystem } from '../core/units.ts';
import {
  applyCheckinSleepAltitude, deriveActualDayFromTrack, latestTrackPoint,
  listCheckins, listDays, listSnapshotsForDate, listSpo2, saveCheckin,
  saveSnapshot, saveSpo2, type Spo2Entry,
} from '../db.ts';
import { captureAltitudeSnapshot } from '../snapshot.ts';
import { altitudeForDate } from '../core/checkins.ts';
import { Btn, Chip, Note, colors, s } from '../ui.tsx';

export default function Today({ units, active, requested }: {
  units: UnitSystem; active: boolean;
  requested?: { context: CheckinContext; nonce: number } | null;
}) {
  const today = localDateStr();
  const [context, setContext] = useState<CheckinContext>('morning');
  const [answers, setAnswers] = useState<Answers>({});
  const [note, setNote] = useState('');
  const [checkins, setCheckins] = useState<Checkin[]>([]);
  const [spo2List, setSpo2List] = useState<Spo2Entry[]>([]);
  const [altFt, setAltFt] = useState<number | null>(null);
  const [altSource, setAltSource] = useState('');
  const [f, setF] = useState({ spo2: '', pi: '', hr: '', note: '' });
  const [watch, setWatch] = useState({ hrv: '', rhr: '' });
  const [snapStatus, setSnapStatus] = useState('');
  const [saving, setSaving] = useState(false);
  const [snapshots, setSnapshots] = useState<SnapshotRecord[]>([]);
  const contextRef = useRef<CheckinContext>('morning');
  const loadedOnce = useRef(false);

  const load = useCallback(async (select?: CheckinContext) => {
    const [cs, es, days, latest, snaps] = await Promise.all([
      listCheckins(60), listSpo2(20), listDays(), latestTrackPoint(),
      listSnapshotsForDate(today)]);
    setCheckins(cs); setSpo2List(es); setSnapshots(snaps);
    const fromDay = altitudeForDate(days, today);
    const trackAltFt = latest?.baroAltM ?? latest?.gpsAltM;
    if (trackAltFt != null && Date.now() - latest!.ts < 6 * 3600e3) {
      setAltFt(Math.round(trackAltFt / 0.3048)); setAltSource('phone track (recent)');
    } else { setAltFt(fromDay.altitudeFt); setAltSource(fromDay.altitudeSource); }
    const ctx = select ?? (loadedOnce.current
      ? contextRef.current : suggestedContext({ checkins: cs, snapshots: snaps }));
    loadedOnce.current = true;
    contextRef.current = ctx; setContext(ctx);
    const existing = cs.find(c => c.date === today && c.context === ctx);
    setAnswers(existing?.answers ?? {}); setNote(existing?.note ?? '');
  }, [today]);
  useEffect(() => { if (active) load().catch(e => Alert.alert('Load failed', String(e))); }, [active, load]);
  // Notification tap / toast: open the optional check-in for that context.
  useEffect(() => {
    if (requested) load(requested.context).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requested?.nonce]);

  const pickContext = (c: CheckinContext) => {
    contextRef.current = c; setContext(c);
    const existing = checkins.find(x => x.date === today && x.context === c);
    setAnswers(existing?.answers ?? {}); setNote(existing?.note ?? '');
  };
  const score = scoreCheckin(answers, context);
  const due = dueCheckins({ checkins, snapshots });
  const existingRow = checkins.find(c => c.date === today && c.context === context);
  const contextSnaps = snapshots.filter(s => s.context === context);
  const highestSnap = snapshots.reduce<SnapshotRecord | null>(
    (best, s) => (s.altitudeFt != null
      && (best?.altitudeFt == null || s.altitudeFt > best.altitudeFt) ? s : best), null);
  const fmtTime = (iso?: string | null) => iso
    ? new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';

  // Flexible midday: tap at the highpoint, whenever that is. Counts as a
  // midday snapshot / day-max candidate; several per day are kept and the
  // highest timestamped snapshot is the day max. No check-in required.
  const snapshotNow = async () => {
    if (saving) return;
    setSaving(true);
    try {
      setSnapStatus('Capturing highpoint snapshot (GPS + barometer, a few seconds)…');
      const snap = await captureAltitudeSnapshot({ kind: 'highpoint' });
      if (snap.altitudeFt == null) throw new Error('No altitude fix.');
      const timestamp = new Date().toISOString();
      await saveSnapshot({
        date: today, context: 'midday', kind: 'highpoint', timestamp,
        altitudeFt: snap.altitudeFt, source: snap.source,
        gpsAltM: snap.gpsAltM, baroAltM: snap.baroAltM,
        pressureHpa: snap.pressureHpa, altAccuracyM: snap.altAccuracyM,
        note: 'Snapshot now (highpoint) — midday whenever you are highest.',
      });
      await deriveActualDayFromTrack(today).catch(() => null);
      setAltFt(snap.altitudeFt); setAltSource(snap.source);
      setSnapStatus(`Highpoint snapshot ${formatAltitudeFt(snap.altitudeFt, units)} ` +
        `at ${fmtTime(timestamp)} — day-max candidate. Midday check-in stays optional.`);
      load('midday');
    } catch (e) {
      setSnapStatus(`Snapshot failed (${e instanceof Error ? e.message : String(e)}).`);
    } finally { setSaving(false); }
  };
  const save = async () => {
    if (!score.answered && !watch.hrv && !watch.rhr) {
      Alert.alert('Check-in is optional',
        existingRow?.snapshotTimestamp
          ? 'The altitude snapshot is already saved — answer any items, or just leave it.'
          : 'Answer any items to save a check-in, or leave it: the scheduled ' +
            'auto snapshot still captures your altitude.');
      return;
    }
    if (saving) return;
    setSaving(true);
    // If a snapshot already exists for this context (auto at the scheduled
    // time, or an earlier manual/highpoint one), keep it and its timestamp
    // — this check-in just adds answers. Otherwise capture one now; a
    // manual snapshot before the scheduled time satisfies that context
    // (no auto duplicate, no notification).
    let snap = null as Awaited<ReturnType<typeof captureAltitudeSnapshot>> | null;
    let snapTimestamp: string | null = existingRow?.snapshotTimestamp ?? null;
    if (!snapTimestamp) {
      try {
        setSnapStatus('Capturing altitude snapshot (GPS + barometer, a few seconds)…');
        snap = await captureAltitudeSnapshot({ kind: 'manual-checkin' });
        if (snap.altitudeFt == null) throw new Error('No altitude fix.');
        snapTimestamp = new Date().toISOString();
        await saveSnapshot({
          date: today, context, kind: 'manual-checkin', timestamp: snapTimestamp,
          altitudeFt: snap.altitudeFt, source: snap.source,
          gpsAltM: snap.gpsAltM, baroAltM: snap.baroAltM,
          pressureHpa: snap.pressureHpa, altAccuracyM: snap.altAccuracyM,
        });
        setAltFt(snap.altitudeFt); setAltSource(snap.source);
        setSnapStatus(`Snapshot: ${formatAltitudeFt(snap.altitudeFt, units)} (${snap.source})`);
      } catch (e) {
        setSnapStatus(`Snapshot failed (${e instanceof Error ? e.message : String(e)}); ` +
          'check-in saved anyway — the scheduled auto snapshot will still capture altitude.');
      }
    }
    try {
      const nowIso = new Date().toISOString();
      const saved = await saveCheckin(normalizeCheckin({
        date: today, context, answers, note,
        timestamp: nowIso, checkinTimestamp: nowIso,
        snapshotTimestamp: snapTimestamp,
        altitudeFt: snap?.altitudeFt ?? existingRow?.altitudeFt ?? altFt,
        altitudeSource: snap?.source ?? existingRow?.altitudeSource ?? altSource,
        gpsAltM: snap?.gpsAltM ?? existingRow?.gpsAltM ?? null,
        baroAltM: snap?.baroAltM ?? existingRow?.baroAltM ?? null,
        pressureHpa: snap?.pressureHpa ?? existingRow?.pressureHpa ?? null,
        altAccuracyM: snap?.altAccuracyM ?? existingRow?.altAccuracyM ?? null,
        overnightHrvMs: watch.hrv === '' ? existingRow?.overnightHrvMs ?? null : Number(watch.hrv),
        overnightRestingHrBpm: watch.rhr === '' ? existingRow?.overnightRestingHrBpm ?? null : Number(watch.rhr),
      }));
      const sleepDate = await applyCheckinSleepAltitude(saved);
      Alert.alert('Saved', `${context} check-in, composite ${score.composite?.toFixed(1)} / 5` +
        (saved.snapshotTimestamp
          ? `\nAltitude snapshot ${formatAltitudeFt(saved.altitudeFt, units)} ` +
            `at ${fmtTime(saved.snapshotTimestamp)} (${saved.altitudeSource}).` : '') +
        (sleepDate
          ? `\nSleep altitude for ${sleepDate} set from the snapshot — no need to record overnight.`
          : ''));
      load(context);
    } finally { setSaving(false); }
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
      <Note>Altitude snapshots are automatic at the scheduled times, then a
        notification offers the optional check-in — ignoring it loses nothing,
        the snapshot is already saved. Midday is flexible: it means whenever
        you're highest, so tap Snapshot now at the highpoint. Evening snapshot
        sets tonight's sleep altitude, morning confirms it — no overnight
        recording.</Note>
      <View style={[s.row, { marginTop: 10 }]}>
        <Btn primary label={saving ? 'Capturing…' : '⛰ Snapshot now — highpoint'}
          onPress={snapshotNow} />
        <Text style={s.body}>counts as midday / day-max candidate</Text>
      </View>
      {snapStatus ? <Text style={s.muted}>{snapStatus}</Text> : null}
      {snapshots.length > 0 && (
        <View style={{ marginTop: 8 }}>
          <Text style={s.body}>Today's snapshots
            {highestSnap ? ` · highest ${formatAltitudeFt(highestSnap.altitudeFt, units)}` +
              ` at ${fmtTime(highestSnap.timestamp)}` : ''}</Text>
          {snapshots.map(snap => (
            <Text key={snap.id} style={s.muted}>
              {fmtTime(snap.timestamp)} · {formatAltitudeFt(snap.altitudeFt, units)} ·{' '}
              {snap.kind === 'scheduled-auto' ? `auto (${snap.context})`
                : snap.kind === 'highpoint' ? 'highpoint (midday)'
                : `check-in (${snap.context})`}
              {highestSnap?.id === snap.id ? ' · day max so far' : ''}
            </Text>
          ))}
        </View>
      )}
      <View style={[s.row, { marginTop: 10 }]}>
        {due.map(d => (
          <Chip key={d.context} active={context === d.context}
            label={`${d.context} ${d.promptTime} · ` +
              (d.checkinDone ? 'check-in done'
                : d.snapshotCaptured ? 'snapshot ✓ · check-in optional' : d.status)}
            onPress={() => pickContext(d.context)} />
        ))}
      </View>

      <Text style={s.h2}>{context} check-in — optional (1 = best, 5 = worst)</Text>
      {existingRow?.snapshotTimestamp ? (
        <Note>Snapshot already saved: {formatAltitudeFt(existingRow.altitudeFt, units)} at{' '}
          {fmtTime(existingRow.snapshotTimestamp)} ({existingRow.altitudeSource}).
          {existingRow.checkinTimestamp
            ? ` Check-in saved ${fmtTime(existingRow.checkinTimestamp)}.`
            : ' Add answers only if you want to.'}
          {contextSnaps.length > 1
            ? ` ${contextSnaps.length} ${context} snapshots today; highest counts for day max.`
            : ''}</Note>
      ) : (
        <Note>No {context} snapshot yet — saving this check-in captures one now
          (and satisfies the scheduled auto snapshot), or the auto snapshot
          fires at the scheduled time either way.</Note>
      )}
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
      <Text style={s.h2}>Overnight watch (morning, Garmin)</Text>
      <View style={s.row}>
        <TextInput style={s.input} placeholder="HRV ms" keyboardType="numeric"
          placeholderTextColor={colors.muted} value={watch.hrv}
          onChangeText={v => setWatch({ ...watch, hrv: v })} />
        <TextInput style={s.input} placeholder="Resting HR bpm" keyboardType="numeric"
          placeholderTextColor={colors.muted} value={watch.rhr}
          onChangeText={v => setWatch({ ...watch, rhr: v })} />
      </View>
      {existingRow?.overnightHrvMs != null || existingRow?.overnightRestingHrBpm != null ? (
        <Note>Saved: HRV {existingRow.overnightHrvMs ?? '–'} ms · resting HR {existingRow.overnightRestingHrBpm ?? '–'} bpm</Note>) : null}
      <TextInput style={[s.input, { marginBottom: 10 }]} placeholder="Note (optional)"
        placeholderTextColor={colors.muted} value={note} onChangeText={setNote} />
      <View style={s.row}>
        <Btn primary label={saving ? 'Saving…' : 'Save optional check-in'} onPress={save} />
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
