// Altitude Acclimatization — the phone app IS the browser PWA.
// One full-screen WebView running the exact bundled PWA (Current Trip /
// Trip Viewer / Trip Builder / Log / Settings). No extra native
// sections or tabs around it (Mark, Dec 17: build what we worked out
// in the browser).
import React from 'react';
import { SafeAreaView } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import Pwa from './src/screens/Pwa.tsx';

export default function App() {
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#0e1d3e' }}>
      <StatusBar style="light" />
      <Pwa />
    </SafeAreaView>
  );
}
