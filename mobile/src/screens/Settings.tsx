import React, { useCallback, useEffect, useState } from 'react';
import { Alert, ScrollView, Share, Text, View } from 'react-native';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { DEFAULT_PROMPT_TIMES } from '../core/checkins.ts';
import { unitLabels, type UnitSystem } from '../core/units.ts';
import { buildExportBundle, getSetting, listCheckins, listSpo2, setSetting, snapshotCount, trackPointCount } from '../db.ts';
import { cancelCheckinPrompts, promptsScheduled, scheduleCheckinPrompts } from '../notifications.ts';
import { autoSnapshotsEnabled, setAutoSnapshotsEnabled } from '../autoSnapshots.ts';
import { Btn, Chip, Note, s } from '../ui.tsx';

export default function Settings({ units, setUnits, active }: {
  units: UnitSystem; setUnits: (u: UnitSystem) => void; active: boolean;
}) {
  const [counts, setCounts] = useState({ checkins: 0, snapshots: 0, spo2: 0, points: 0 });
  const [prompts, setPrompts] = useState(false);
  const [qnh, setQnh] = useState<string | null>(null);
  const [autoSnap, setAutoSnap] = useState(true);

  const load = useCallback(async () => {
    const [cs, es, points, snaps, scheduled, storedQnh] = await Promise.all([
      listCheckins(5000), listSpo2(5000), trackPointCount(), snapshotCount(),
      promptsScheduled(), getSetting('qnhHpa')]);
    setCounts({ checkins: cs.length, snapshots: snaps, spo2: es.length, points });
    setPrompts(scheduled); setQnh(storedQnh);
    setAutoSnap(await autoSnapshotsEnabled());
  }, []);
  useEffect(() => { if (active) load().catch(() => {}); }, [active, load]);

  const chooseUnits = async (u: UnitSystem) => {
    setUnits(u);
    await setSetting('unitSystem', u);
  };

  const exportJson = async () => {
    try {
      const json = await buildExportBundle();
      const name = `altitude-export-${new Date().toISOString().slice(0, 10)}.json`;
      if (FileSystem.documentDirectory && await Sharing.isAvailableAsync()) {
        const uri = FileSystem.documentDirectory + name;
        await FileSystem.writeAsStringAsync(uri, json);
        await Sharing.shareAsync(uri, { mimeType: 'application/json', dialogTitle: name });
      } else {
        await Share.share({ title: name, message: json });
      }
    } catch (e) { Alert.alert('Export failed', String(e)); }
  };

  return (
    <ScrollView style={s.screen} contentContainerStyle={{ paddingBottom: 40 }}>
      <Text style={s.h1}>Settings</Text>

      <Text style={s.h2}>Units</Text>
      <View style={s.row}>
        <Chip label="Imperial (ft / mi / °F)" active={units === 'imperial'}
          onPress={() => chooseUnits('imperial')} />
        <Chip label="SI (m / km / °C)" active={units === 'si'}
          onPress={() => chooseUnits('si')} />
      </View>
      <Note>Display only ({unitLabels(units).system} now). Storage stays canonical
        (feet for day records, metres for track points), so exports never change
        with the toggle. Persisted on-device.</Note>

      <Text style={s.h2}>Snapshot notifications</Text>
      <Text style={s.body}>
        At {DEFAULT_PROMPT_TIMES.morning} / {DEFAULT_PROMPT_TIMES.midday} /{' '}
        {DEFAULT_PROMPT_TIMES.evening} the phone first captures an altitude
        snapshot automatically, then notifies you —{' '}
        {prompts ? 'notifications on' : 'notifications off/not permitted'}.
        Tapping opens the optional check-in for that context; ignoring it
        loses nothing. No notification if you already checked in or took a
        manual/highpoint snapshot for that context.
      </Text>
      <View style={[s.row, { marginTop: 10 }]}>
        <Btn primary label="Enable notifications" onPress={async () => {
          const ok = await scheduleCheckinPrompts();
          Alert.alert('Notifications', ok
            ? 'On — snapshot first, then an optional check-in prompt.'
            : 'Notification permission was not granted.');
          load();
        }} />
        <Btn label="Mute notifications" onPress={async () => { await cancelCheckinPrompts(); load(); }} />
      </View>
      <Note>Local notifications only; no server. Muting stops the prompt,
        not the snapshot. Samsung battery optimization can delay the
        background capture — set this app to "Unrestricted" battery use.</Note>

      <Text style={s.h2}>Auto altitude snapshots</Text>
      <Text style={s.body}>
        {autoSnap ? 'On (default)' : 'Off'} — at each scheduled time the
        phone captures one altitude snapshot in the background regardless of
        any check-in (marked auto, real timestamp stored), then prompts for
        the optional check-in. Midday is flexible: "Snapshot now" at the
        highpoint counts as the midday snapshot, several snapshots a day are
        kept, and the highest is the day max. No continuous recording, ever,
        unless you start an activity session yourself.
      </Text>
      <View style={[s.row, { marginTop: 10 }]}>
        <Chip label="Auto snapshots on" active={autoSnap}
          onPress={async () => { await setAutoSnapshotsEnabled(true); load(); }} />
        <Chip label="Off" active={!autoSnap}
          onPress={async () => { await setAutoSnapshotsEnabled(false); load(); }} />
      </View>
      <Note>Needs background location ("Allow all the time") for the auto
        capture; manual/highpoint snapshots need only foreground location.
        Android may defer the background task by minutes — the stored
        timestamp is when it actually ran.</Note>

      <Text style={s.h2}>Data (offline, on this phone)</Text>
      <Text style={s.body}>
        {counts.snapshots} snapshots · {counts.checkins} check-ins · {counts.spo2} SpO2 readings · {counts.points} track points
        {qnh ? ` · barometer QNH ${Number(qnh).toFixed(1)} hPa` : ' · barometer uncalibrated'}
      </Text>
      <View style={[s.row, { marginTop: 10 }]}>
        <Btn primary label="Export JSON" onPress={exportJson} />
        {qnh && <Btn label="Reset barometer calibration" onPress={async () => {
          await setSetting('qnhHpa', ''); load();
        }} />}
      </View>
      <Note>Export is the same v3 bundle shape the PWA imports (plus trackPoints),
        so phone data merges back into the desktop/PWA copy. Nothing leaves the
        phone until you share the file.</Note>

      <Text style={s.h2}>About</Text>
      <Text style={s.muted}>
        Altitude Acclimatization 0.1.0 — offline-first companion to the PWA.
        Model, check-in scales, and planned South America days are ported from
        the PWA core unchanged. Not medical advice; symptoms and judgment win
        over any model number.
      </Text>
    </ScrollView>
  );
}
