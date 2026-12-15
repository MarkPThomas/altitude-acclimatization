import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, ScrollView, Text, View } from 'react-native';
import * as Location from 'expo-location';
import { Barometer } from 'expo-sensors';
import { localDateStr } from '../core/checkins.ts';
import { pressureToAltitudeM, seaLevelPressureForAltitude, STANDARD_QNH_HPA } from '../core/altimeter.ts';
import { summarizeDay, type DayTrackSummary } from '../core/track.ts';
import { formatAltitudeM, type UnitSystem } from '../core/units.ts';
import { deriveActualDayFromTrack, getSetting, insertTrackPoint, listTrackPoints, setSetting, trackPointCount } from '../db.ts';
import { isRecording, locationToPoint, permissionState, RECORDING_OPTS, requestPermissions, startRecording, stopRecording, type PermissionState } from '../tracking.ts';
import { Btn, Note, colors, s } from '../ui.tsx';

export default function Track({ units, active }: { units: UnitSystem; active: boolean }) {
  const [perms, setPerms] = useState<PermissionState | null>(null);
  const [recording, setRecording] = useState(false);
  const [gpsAltM, setGpsAltM] = useState<number | null>(null);
  const [altAccM, setAltAccM] = useState<number | null>(null);
  const [pressure, setPressure] = useState<number | null>(null);
  const [baroAvailable, setBaroAvailable] = useState<boolean | null>(null);
  const [qnh, setQnh] = useState(STANDARD_QNH_HPA);
  const [qnhCalibrated, setQnhCalibrated] = useState(false);
  const [summary, setSummary] = useState<DayTrackSummary | null>(null);
  const [totalPoints, setTotalPoints] = useState(0);
  const pressureRef = useRef<number | null>(null);
  const qnhRef = useRef(STANDARD_QNH_HPA);
  const recordingRef = useRef(false);

  const refresh = useCallback(async () => {
    const [p, rec, count, storedQnh] = await Promise.all([
      permissionState(), isRecording(), trackPointCount(), getSetting('qnhHpa')]);
    setPerms(p); setRecording(rec); recordingRef.current = rec; setTotalPoints(count);
    if (storedQnh) {
      const v = Number(storedQnh);
      if (v > 800 && v < 1100) { setQnh(v); qnhRef.current = v; setQnhCalibrated(true); }
    }
    const today = localDateStr();
    const pts = await listTrackPoints(new Date(`${today}T00:00:00`).getTime() - 864e5);
    setSummary(summarizeDay(pts, today));
  }, []);
  useEffect(() => { if (active) refresh().catch(() => {}); }, [active, refresh]);

  // Live sensors while this tab is open: barometer stream + GPS watch.
  // Foreground points are also stored (with pressure) when recording.
  useEffect(() => {
    if (!active) return;
    let baroSub: { remove: () => void } | null = null;
    let locSub: Location.LocationSubscription | null = null;
    let cancelled = false;
    (async () => {
      const available = await Barometer.isAvailableAsync().catch(() => false);
      if (cancelled) return;
      setBaroAvailable(available);
      if (available) {
        Barometer.setUpdateInterval(2000);
        baroSub = Barometer.addListener(({ pressure: hpa }) => {
          setPressure(hpa); pressureRef.current = hpa;
        });
      }
      const p = await permissionState();
      if (!p.foreground || cancelled) return;
      locSub = await Location.watchPositionAsync(RECORDING_OPTS, loc => {
        setGpsAltM(loc.coords.altitude ?? null);
        setAltAccM(loc.coords.altitudeAccuracy ?? null);
        if (recordingRef.current) {
          insertTrackPoint(locationToPoint(loc, 'foreground',
            pressureRef.current, qnhRef.current)).catch(() => {});
        }
      });
    })();
    return () => { cancelled = true; baroSub?.remove(); locSub?.remove(); };
  }, [active, perms?.foreground]);

  const baroAltM = pressureToAltitudeM(pressure, qnh);
  const fusedM = baroAltM ?? gpsAltM;

  const toggleRecording = async () => {
    try {
      if (recording) {
        await stopRecording();
        const derived = await deriveActualDayFromTrack(localDateStr());
        Alert.alert('Recording stopped', derived
          ? `Today derived: max ${formatAltitudeM(derived.maxAltM, units)}, ` +
            `sleep ${formatAltitudeM(derived.sleepAltM, units)} (${derived.sleepMethod}), ` +
            `${derived.points} points. Saved as today's actual day.`
          : 'No usable points today yet, so no actual day was derived.');
      } else {
        await startRecording();
        Alert.alert('Recording', 'GPS altitude is logging in the background ' +
          '(30 s / 20 m). You can lock the phone. Stop at camp or leave it ' +
          'running overnight for a measured sleep altitude.');
      }
      refresh();
    } catch (e) { Alert.alert('Recording', e instanceof Error ? e.message : String(e)); }
  };

  const calibrate = async () => {
    const newQnh = seaLevelPressureForAltitude(pressure, gpsAltM);
    if (newQnh == null) {
      Alert.alert('Calibrate', 'Need both a barometer reading and a GPS altitude first.');
      return;
    }
    setQnh(newQnh); qnhRef.current = newQnh; setQnhCalibrated(true);
    await setSetting('qnhHpa', String(newQnh));
    Alert.alert('Barometer calibrated',
      `QNH set to ${newQnh.toFixed(1)} hPa so barometric altitude matches GPS now. ` +
      'Weather drift will move it again — recalibrate at a known altitude when you can.');
  };

  return (
    <ScrollView style={s.screen} contentContainerStyle={{ paddingBottom: 40 }}>
      <Text style={s.h1}>Track</Text>
      <Text style={s.muted}>
        {recording ? '● Recording in background' : 'Not recording'} · {totalPoints} points stored
      </Text>

      <View style={[s.card, { marginTop: 14 }]}>
        <Text style={s.muted}>Altitude {baroAltM != null ? '(barometer)' : '(GPS)'}</Text>
        <Text style={s.big}>{formatAltitudeM(fusedM, units)}</Text>
        <Text style={s.body}>
          GPS {formatAltitudeM(gpsAltM, units)}
          {altAccM != null ? ` ±${Math.round(altAccM)} m` : ''}
          {'   '}Barometer {baroAvailable === false ? 'not available on this device'
            : pressure != null ? `${pressure.toFixed(1)} hPa → ${formatAltitudeM(baroAltM, units)}`
            : 'waiting…'}
        </Text>
        <Note>
          QNH {qnh.toFixed(1)} hPa{qnhCalibrated ? ' (calibrated)' : ' (standard, uncalibrated — ' +
            'barometric altitude can be off by 100+ m in weather; relative change is still good)'}.
          GPS altitude is WGS84 ellipsoid height, approximate vs mean sea level.
        </Note>
        <View style={[s.row, { marginTop: 10 }]}>
          <Btn label="Calibrate barometer to GPS" onPress={calibrate} />
        </View>
      </View>

      <View style={s.card}>
        <Text style={s.body}>Permissions: foreground {perms?.foreground ? 'granted' : 'not granted'}
          {' · '}background {perms?.background ? 'granted (all the time)' : 'not granted'}</Text>
        {!perms?.background && (
          <Note>Background ("Allow all the time") is what keeps recording going with the
            screen off / app closed. Android may send you to Settings to choose it.</Note>
        )}
        <View style={[s.row, { marginTop: 10 }]}>
          <Btn label="Request permissions" onPress={async () => {
            setPerms(await requestPermissions()); refresh();
          }} />
          <Btn primary={!recording} danger={recording}
            label={recording ? 'Stop recording' : 'Start recording'}
            onPress={toggleRecording} />
        </View>
      </View>

      <Text style={s.h2}>Today derived from track</Text>
      <View style={s.card}>
        {summary && summary.points > 0 ? (
          <Text style={s.body}>
            {summary.points} points · max {formatAltitudeM(summary.maxAltM, units)} ·
            sleep {formatAltitudeM(summary.sleepAltM, units)} ({summary.sleepMethod}) ·
            gain {summary.gainM} m
            {summary.durationMin != null ? ` · ${summary.durationMin} min span` : ''}
          </Text>
        ) : <Text style={s.body}>No points today yet. Start recording before you head out.</Text>}
        <View style={[s.row, { marginTop: 10 }]}>
          <Btn label="Derive + save today's actual day" onPress={async () => {
            const derived = await deriveActualDayFromTrack(localDateStr());
            Alert.alert('Derive', derived
              ? `Saved actual day: max ${formatAltitudeM(derived.maxAltM, units)}, ` +
                `sleep ${formatAltitudeM(derived.sleepAltM, units)} (${derived.sleepMethod}).`
              : 'No usable points today.');
            refresh();
          }} />
          <Btn label="Refresh" onPress={refresh} />
        </View>
        <Note>Day max uses a rolling median so one GPS spike does not count. Sleep altitude
          is the median of 22:00–05:00 points when recording ran overnight, else where the
          day ended. Background points are GPS-only (barometer streams foreground-only).</Note>
      </View>
      <Text style={{ color: colors.muted, fontSize: 13 }}>
        Battery: 30 s / 20 m High-accuracy GPS. Fine for a summit day on the S24;
        stop at camp if you need the charge more than the overnight trace.
      </Text>
    </ScrollView>
  );
}
