// Altitude Acclimatization — offline-first Expo app (Android-first, S24).
// Tabs: Today (check-ins + SpO2), Track (GPS/barometer recording),
// Trips (planned vs actual + model), Settings (units/prompts/export).
import React, { useEffect, useState } from 'react';
import { Pressable, SafeAreaView, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import './src/tracking.ts'; // registers the background location task
import Today from './src/screens/Today.tsx';
import Track from './src/screens/Track.tsx';
import Trips from './src/screens/Trips.tsx';
import Settings from './src/screens/Settings.tsx';
import { getDb, getSetting } from './src/db.ts';
import { normalizeUnitSystem, type UnitSystem } from './src/core/units.ts';
import { colors } from './src/ui.tsx';

const TABS = ['Today', 'Track', 'Trips', 'Settings'] as const;
type Tab = (typeof TABS)[number];

export default function App() {
  const [tab, setTab] = useState<Tab>('Today');
  const [units, setUnits] = useState<UnitSystem>('imperial');
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    (async () => {
      await getDb(); // create tables + seed planned days
      setUnits(normalizeUnitSystem(await getSetting('unitSystem')));
      setReady(true);
    })().catch(e => setError(String(e)));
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
            {tab === 'Today' && <Today units={units} active={tab === 'Today'} />}
            {tab === 'Track' && <Track units={units} active={tab === 'Track'} />}
            {tab === 'Trips' && <Trips units={units} active={tab === 'Trips'} />}
            {tab === 'Settings' && (
              <Settings units={units} setUnits={setUnits} active={tab === 'Settings'} />
            )}
          </>
        )}
      </View>
      <View style={{ flexDirection: 'row', borderTopColor: colors.line,
        borderTopWidth: 1, backgroundColor: '#0e2436' }}>
        {TABS.map(t => (
          <Pressable key={t} onPress={() => setTab(t)}
            style={{ flex: 1, paddingVertical: 14, alignItems: 'center' }}>
            <Text style={{ color: tab === t ? colors.accent : colors.muted,
              fontWeight: tab === t ? '700' : '500', fontSize: 15 }}>{t}</Text>
          </Pressable>
        ))}
      </View>
    </SafeAreaView>
  );
}
