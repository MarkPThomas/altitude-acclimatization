// Canonical PWA UI in a WebView — the phone shows exactly the browser
// product (Current Trip / Trip Viewer / Trip Builder / Log / Settings).
// Native Today/Track captures are bridged into the PWA store on load and
// whenever this tab becomes active again.
import React, { useCallback, useEffect, useRef } from 'react';
import { WebView } from 'react-native-webview';
import { PWA_HTML } from '../pwaHtml.ts';
import { listCheckins, listSnapshots, listSpo2 } from '../db.ts';

export default function Pwa({ active }: { active: boolean }) {
  const ref = useRef<WebView>(null);
  const sendBridge = useCallback(async () => {
    try {
      const [checkins, snapshots, spo2] = await Promise.all([
        listCheckins(500), listSnapshots(5000), listSpo2(500),
      ]);
      const payload = JSON.stringify({ checkins, snapshots, spo2 });
      ref.current?.injectJavaScript(
        `window.__nativeBridge && window.__nativeBridge(${payload}); true;`);
    } catch { /* PWA still works standalone */ }
  }, []);
  useEffect(() => { if (active) sendBridge(); }, [active, sendBridge]);
  return (
    <WebView
      ref={ref}
      source={{ html: PWA_HTML, baseUrl: 'https://altitude.local/' }}
      originWhitelist={['*']}
      javaScriptEnabled
      domStorageEnabled
      allowFileAccess
      setSupportMultipleWindows={false}
      onLoadEnd={sendBridge}
      style={{ flex: 1 }}
    />
  );
}
