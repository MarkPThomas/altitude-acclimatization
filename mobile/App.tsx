// Altitude Acclimatization — offline-first Expo app (Android-first, S24).
// Tabs (Mark, Dec 15 layout): Today (auto/manual/highpoint altitude
// snapshots + optional check-ins + SpO2), Current Trip (interactive
// recorded/planned/AA-SA-CA chart), Trip Viewer (planned vs actual +
// model, editable trip title, prior-trip browse), Trip Builder
// (edit/add planned sleep/max days), Track (optional activity session
// for day max — never continuous/overnight by default), Settings
// (units/snapshot notifications/export).
import React, { useEffect, useState } from 'react';
import { Pressable, SafeAreaView, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import './src/tracking.ts'; // registers the optional activity-session task
import './src/autoSnapshots.ts'; // registers the scheduled auto-snapshot task
import Today from './src/screens/Today.tsx';
import Graph from './src/screens/Graph.tsx';
import Track from './src/screens/Track.tsx';
import Trips from './src/screens/Trips.tsx';
import Builder from './src/screens/Builder.tsx';
import Settings from './src/screens/Settings.tsx';
import * as Notifications from 'expo-notifications';
import { getDb, getSetting } from './src/db.ts';
import { registerAutoSnapshots } from './src/autoSnapshots.ts';
import { ensureSnapshotNotifications } from './src/notifications.ts';
import { CONTEXTS, type CheckinContext } from './src/core/checkins.ts';
import { normalizeUnitSystem, type UnitSystem } from './src/core/units.ts';
import { colors } from './src/ui.tsx';

const TABS = [
  { key: 'Today', label: 'Today' },
  { key: 'Current', label: 'Current\nTrip' },
  { key: 'Viewer', label: 'Trip\nViewer' },
  { key: 'Builder', label: 'Trip\nBuilder' },
  { key: 'Track', label: 'Track' },
  { key: 'Settings', label: 'Settings' },
] as const;
type Tab = (typeof TABS)[number]['key'];

export default function App() {
  const [tab, setTab] = useState<Tab>('Today');
  const [units, setUnits] = useState<UnitSystem>('imperial');
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  // Notification tap / toast -> Today at that check-in context.
  const [requested, setRequested] = useState<
    { context: CheckinContext; nonce: number } | null>(null);
  const [toast, setToast] = useState<
    { context: CheckinContext; text: string } | null>(null);
  const openCheckin = (context: CheckinContext) => {
    setTab('Today');
    setRequested({ context, nonce: Date.now() });
    setToast(null);
  };

  useEffect(() => {
    (async () => {
      await getDb(); // create tables + seed planned days
      ensureSnapshotNotifications().catch(() => {});
      // Auto-snapshots on by default; immediate check backfills a just-
      // passed scheduled time and surfaces a tappable toast.
      registerAutoSnapshots().then(captured => {
        const first = captured[0];
        if (first) setToast({ context: first.context,
          text: `${first.context} altitude snapshot saved — ` +
            'tap for the optional check-in.' });
      }).catch(() => {});
      setUnits(normalizeUnitSystem(await getSetting('unitSystem')));
      setReady(true);
    })().catch(e => setError(String(e)));
    const ctxOf = (data: any): CheckinContext | null =>
      CONTEXTS.includes(data?.context) ? data.context : null;
    // Tap on the system notification (background/killed) opens the
    // optional check-in for that context; snapshot is already stored.
    const responseSub = Notifications.addNotificationResponseReceivedListener(r => {
      const context = ctxOf(r.notification.request.content.data);
      if (context) openCheckin(context);
    });
    Notifications.getLastNotificationResponseAsync().then(r => {
      const context = ctxOf(r?.notification.request.content.data);
      if (context) openCheckin(context);
    }).catch(() => {});
    // Foreground delivery: in-app toast instead of a system banner.
    const receivedSub = Notifications.addNotificationReceivedListener(n => {
      const context = ctxOf(n.request.content.data);
      if (context) setToast({ context,
        text: `${n.request.content.title || 'Altitude snapshot saved'} — ` +
          'tap for the optional check-in.' });
    });
    return () => { responseSub.remove(); receivedSub.remove(); };
  }, []);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <StatusBar style="light" />
      <View style={{ flex: 1 }}>
        {!ready ? (
          <Text style={{ color: colors.ink, padding: 20 }}>
            {error ? `Database failed to open: ${error}` : 'Opening offline database…'}
          </Text>
        ) : (
          <>
            {tab === 'Today' && <Today units={units} active={tab === 'Today'} requested={requested} />}
            {tab === 'Current' && <Graph units={units} active={tab === 'Current'} />}
            {tab === 'Viewer' && <Trips units={units} active={tab === 'Viewer'} />}
            {tab === 'Builder' && <Builder units={units} active={tab === 'Builder'} />}
            {tab === 'Track' && <Track units={units} active={tab === 'Track'} />}
            {tab === 'Settings' && (
              <Settings units={units} setUnits={setUnits} active={tab === 'Settings'} />
            )}
          </>
        )}
      </View>
      {toast && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8,
          backgroundColor: colors.card, borderTopColor: colors.accent,
          borderTopWidth: 1, paddingHorizontal: 14, paddingVertical: 10 }}>
          <Pressable style={{ flex: 1 }} onPress={() => openCheckin(toast.context)}>
            <Text style={{ color: colors.ink, fontSize: 14 }}>{toast.text}</Text>
          </Pressable>
          <Pressable onPress={() => setToast(null)} hitSlop={10}>
            <Text style={{ color: colors.muted, fontSize: 16 }}>✕</Text>
          </Pressable>
        </View>
      )}
      <View style={{ flexDirection: 'row', borderTopColor: colors.line,
        borderTopWidth: 1, backgroundColor: '#0e2436' }}>
        {TABS.map(t => (
          <Pressable key={t.key} onPress={() => setTab(t.key)}
            style={{ flex: 1, paddingVertical: 8, alignItems: 'center',
              justifyContent: 'center' }}>
            <Text style={{ color: tab === t.key ? colors.accent : colors.muted,
              fontWeight: tab === t.key ? '700' : '500', fontSize: 12,
              textAlign: 'center', lineHeight: 15 }}>{t.label}</Text>
          </Pressable>
        ))}
      </View>
    </SafeAreaView>
  );
}
