// Altitude Acclimatization — the phone app IS the browser PWA.
// One full-screen WebView running the exact bundled PWA. Follows
// system theme everywhere (Mark, Dec 28).
import React from 'react';
import { SafeAreaView, useColorScheme } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import Pwa from './src/screens/Pwa.tsx';

export default function App() {
  const dark = useColorScheme() === 'dark';
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: dark ? '#101418' : '#f6f8fa' }}>
      <StatusBar style="auto" />
      <Pwa />
    </SafeAreaView>
  );
}
