// Canonical PWA UI in a WebView — exactly the browser product
// (Current Trip / Trip Viewer / Trip Builder / Log / Settings),
// bundled offline as one inline script. Load errors surface with a
// retry instead of a silent error page.
import React, { useRef, useState } from 'react';
import { Pressable, Text, useColorScheme, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { PWA_HTML } from '../pwaHtml.ts';

export default function Pwa() {
  const ref = useRef<WebView>(null);
  const [error, setError] = useState('');
  const dark = useColorScheme() === 'dark';
  const bg = dark ? '#101418' : '#f6f8fa';
  const ink = dark ? '#e8ecef' : '#17202a';
  if (error) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center',
        padding: 24, gap: 16, backgroundColor: bg }}>
        <Text style={{ color: ink, fontSize: 16, textAlign: 'center' }}>
          {`The app page failed to load.\n${error}`}
        </Text>
        <Pressable onPress={() => setError('')}
          style={{ backgroundColor: '#2277cc', borderRadius: 8,
            paddingHorizontal: 20, paddingVertical: 12 }}>
          <Text style={{ color: '#fff', fontSize: 16 }}>Retry</Text>
        </Pressable>
      </View>
    );
  }
  return (
    <WebView
      ref={ref}
      source={{ html: PWA_HTML, baseUrl: 'https://altitude.local/' }}
      originWhitelist={['*']}
      javaScriptEnabled
      domStorageEnabled
      allowFileAccess
      setSupportMultipleWindows={false}
      forceDarkOn={false}
      onError={e => setError(e.nativeEvent.description || 'WebView error')}
      onHttpError={e => setError(`HTTP ${e.nativeEvent.statusCode}`)}
      style={{ flex: 1, backgroundColor: bg }}
    />
  );
}
